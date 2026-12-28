import type { z } from "zod";

/**
 * One REST endpoint, described once and used by both sides: the API validates what it
 * receives against `params`, `query` and `body` and what it sends against `response`, and
 * the web client validates what it receives.
 */
type Endpoint = {
  /** Path parameters are written as in Fastify: "/recipes/:id". */
  path: `/${string}`;
  response: z.ZodType;
  params?: z.ZodType<unknown, Record<string, string>>;
  query?: z.ZodType<unknown, QueryValues>;
};

/** What an address can carry. A list repeats its name, and `undefined` is left out. */
export type QueryValues = Record<string, string | number | string[] | undefined>;

export type EndpointContract =
  | (Endpoint & { method: "GET" | "DELETE"; body?: undefined })
  | (Endpoint & { method: "POST" | "PUT"; body: z.ZodType });

export type EndpointResponse<T extends EndpointContract> = z.output<T["response"]>;

/** What the caller of an endpoint has to send: only the parts that the endpoint has. */
export type EndpointInput<T extends EndpointContract> = {
  [
    Part in "params" | "query" | "body" as T[Part] extends z.ZodType ? Part : never
  ]: T[Part] extends z.ZodType ? z.input<T[Part]> : never;
};

export function defineEndpoint<const T extends EndpointContract>(contract: T): T {
  return contract;
}
