import type { z } from "zod";

/**
 * One REST endpoint, described once and used by both sides: the API validates what it
 * receives against `body` and what it sends against `response`, and the web client
 * validates what it receives.
 *
 * Path parameters are added here by the first phase that needs them.
 */
export type EndpointContract<
  TResponse extends z.ZodType = z.ZodType,
  TBody extends z.ZodType = z.ZodType,
> =
  | { method: "GET"; path: `/${string}`; response: TResponse; body?: undefined }
  | { method: "POST"; path: `/${string}`; response: TResponse; body: TBody };

export type EndpointResponse<T extends EndpointContract> = z.output<T["response"]>;

/** What the caller of an endpoint has to send. `undefined` for an endpoint without a body. */
export type EndpointBody<T extends EndpointContract> = T["body"] extends z.ZodType
  ? z.input<T["body"]>
  : undefined;

export function defineEndpoint<const T extends EndpointContract>(contract: T): T {
  return contract;
}
