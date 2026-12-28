import type { z } from "zod";

/**
 * One REST endpoint, described once and used by both sides: the API validates what it
 * sends against `response`, and the web client validates what it receives.
 *
 * Request bodies and path parameters are added here by the first phase that needs them.
 */
export interface EndpointContract<TResponse extends z.ZodType = z.ZodType> {
  method: "GET";
  path: `/${string}`;
  response: TResponse;
}

export type EndpointResponse<T extends EndpointContract> = z.output<T["response"]>;

export function defineEndpoint<TResponse extends z.ZodType>(
  contract: EndpointContract<TResponse>,
): EndpointContract<TResponse> {
  return contract;
}
