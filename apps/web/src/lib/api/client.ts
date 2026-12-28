import {
  type EndpointContract,
  type EndpointInput,
  type EndpointResponse,
  type ErrorCode,
  errorResponseSchema,
  type QueryValues,
} from "@przepisy/shared";
import type { z } from "zod";

/** Failures that happen before a usable API response exists. */
export type ApiErrorCode = ErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE";

export class ApiError extends Error {
  override name = "ApiError";

  constructor(
    readonly code: ApiErrorCode,
    readonly details: { status?: number; requestId?: string; cause?: unknown } = {},
  ) {
    super(`API request failed: ${code}`, { cause: details.cause });
  }
}

export interface ApiClientOptions {
  /** Put in front of every path. */
  baseUrl: string;
  timeoutMs?: number;
}

type Signal = { signal?: AbortSignal };

/** An endpoint with parameters, a query or a body cannot be called without them. */
type RequestArguments<T extends EndpointContract> = keyof EndpointInput<T> extends never
  ? [options?: Signal]
  : [options: Signal & EndpointInput<T>];

type RequestOptions = Signal & {
  params?: Record<string, string>;
  query?: QueryValues;
  body?: unknown;
};

/** Puts the parameters into a path such as "/recipes/:id" and adds the query. */
function address(path: string, { params = {}, query = {} }: RequestOptions): string {
  const filled = path.replace(/:(\w+)/g, (_, name: string) =>
    encodeURIComponent(params[name] ?? ""),
  );
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      (Array.isArray(value) ? value : value === undefined ? [] : [value]).map((item) => [
        name,
        String(item),
      ]),
    ),
  ).toString();
  return search ? `${filled}?${search}` : filled;
}

export function createApiClient({ baseUrl, timeoutMs = 20_000 }: ApiClientOptions) {
  return {
    /** Calls an endpoint and returns its validated body. Every failure is an ApiError. */
    async request<T extends EndpointContract>(
      endpoint: T,
      ...[input]: RequestArguments<T>
    ): Promise<EndpointResponse<T>> {
      const options: RequestOptions = input ?? {};
      const { signal, body: requestBody } = options;
      const timeout = AbortSignal.timeout(timeoutMs);
      let response: Response;
      let body: string;
      try {
        response = await fetch(`${baseUrl}${address(endpoint.path, options)}`, {
          method: endpoint.method,
          headers: {
            accept: "application/json",
            ...(requestBody !== undefined && { "content-type": "application/json" }),
          },
          body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        body = await response.text();
      } catch (cause) {
        // Cancelled by the caller, for example because the page was closed: not a failure.
        if (signal?.aborted) throw cause;
        throw new ApiError("NETWORK_ERROR", { cause });
      }

      return readAnswer(endpoint.response, response.status, body) as EndpointResponse<T>;
    },
  };
}

/** Returns the validated body of a good answer, and throws an ApiError for any other. */
export function readAnswer<T extends z.ZodType>(
  schema: T,
  status: number,
  text: string,
): z.output<T> {
  const body = parseJson(text);
  if (status < 200 || status > 299) {
    const failure = errorResponseSchema.safeParse(body);
    if (!failure.success) throw new ApiError("INVALID_RESPONSE", { status });
    const { code, requestId } = failure.data.error;
    throw new ApiError(code, { status, requestId });
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError("INVALID_RESPONSE", { status, cause: result.error });
  }
  return result.data;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
