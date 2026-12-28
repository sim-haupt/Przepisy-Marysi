import {
  type EndpointBody,
  type EndpointContract,
  type EndpointResponse,
  type ErrorCode,
  errorResponseSchema,
} from "@przepisy/shared";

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

/** An endpoint with a body cannot be called without one. */
type RequestArguments<T extends EndpointContract> =
  EndpointBody<T> extends undefined
    ? [options?: { signal?: AbortSignal; body?: undefined }]
    : [options: { signal?: AbortSignal; body: EndpointBody<T> }];

export function createApiClient({ baseUrl, timeoutMs = 20_000 }: ApiClientOptions) {
  return {
    /** Calls an endpoint and returns its validated body. Every failure is an ApiError. */
    async request<T extends EndpointContract>(
      endpoint: T,
      ...[options]: RequestArguments<T>
    ): Promise<EndpointResponse<T>> {
      const { signal, body: requestBody } = options ?? {};
      const timeout = AbortSignal.timeout(timeoutMs);
      let response: Response;
      let body: unknown;
      try {
        response = await fetch(`${baseUrl}${endpoint.path}`, {
          method: endpoint.method,
          headers: {
            accept: "application/json",
            ...(requestBody !== undefined && { "content-type": "application/json" }),
          },
          body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        const text = await response.text();
        body = parseJson(text);
      } catch (cause) {
        // Cancelled by the caller, for example because the page was closed: not a failure.
        if (signal?.aborted) throw cause;
        throw new ApiError("NETWORK_ERROR", { cause });
      }

      const { status } = response;
      if (!response.ok) {
        const failure = errorResponseSchema.safeParse(body);
        if (!failure.success) throw new ApiError("INVALID_RESPONSE", { status });
        const { code, requestId } = failure.data.error;
        throw new ApiError(code, { status, requestId });
      }

      const result = endpoint.response.safeParse(body);
      if (!result.success) {
        throw new ApiError("INVALID_RESPONSE", { status, cause: result.error });
      }
      return result.data as EndpointResponse<T>;
    },
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
