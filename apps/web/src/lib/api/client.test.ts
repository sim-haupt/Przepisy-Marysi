import {
  activateDeviceEndpoint,
  favouriteEndpoint,
  healthEndpoint,
  recipesEndpoint,
} from "@przepisy/shared";
import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";

const healthy = { status: "ok", database: "up", timestamp: "2026-12-28T10:00:00.000Z" };
const client = createApiClient({ baseUrl: "http://api.test" });

function stubFetch(result: () => Promise<Response>) {
  const fetchMock = vi.fn(result);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("api client", () => {
  it("returns a validated response", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(Response.json(healthy)));
    await expect(client.request(healthEndpoint)).resolves.toEqual(healthy);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/health",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("sends a body as JSON", async () => {
    const answer = { status: "authorized" };
    const fetchMock = stubFetch(() => Promise.resolve(Response.json(answer)));
    const body = { token: "a".repeat(43) };
    await client.request(activateDeviceEndpoint, { body });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/device-session",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(body),
        headers: expect.objectContaining({
          "content-type": "application/json",
        }) as unknown,
      }),
    );
  });

  it("puts parameters and a query into the address", async () => {
    const recipe = {
      id: "0198f1f4-0000-7000-8000-000000000001",
      name: "Żurek",
      isFavourite: true,
      categories: [],
      dishPhoto: null,
    };
    let answer: object = recipe;
    const fetchMock = stubFetch(() => Promise.resolve(Response.json(answer)));
    const lastAddress = () => (fetchMock.mock.lastCall as unknown[])[0];

    await client.request(favouriteEndpoint, {
      params: { id: "a/b" },
      body: { isFavourite: true },
    });
    expect(lastAddress()).toBe("http://api.test/recipes/a%2Fb/favourite");

    answer = { recipes: [recipe], total: 1 };
    await client.request(recipesEndpoint, {
      query: {
        search: "żur & sól",
        category: ["1", "2"],
        favourites: undefined,
        offset: 24,
      },
    });
    expect(lastAddress()).toBe(
      "http://api.test/recipes?search=%C5%BCur+%26+s%C3%B3l&category=1&category=2&offset=24",
    );
    await client.request(recipesEndpoint, { query: {} });
    expect(lastAddress()).toBe("http://api.test/recipes");
  });

  it("keeps the code, status and request id of an API error", async () => {
    const error = { code: "DATABASE_UNAVAILABLE", message: "down", requestId: "abc" };
    stubFetch(() => Promise.resolve(Response.json({ error }, { status: 503 })));
    await expect(client.request(healthEndpoint)).rejects.toMatchObject({
      name: "ApiError",
      code: "DATABASE_UNAVAILABLE",
      details: { status: 503, requestId: "abc" },
    });
  });

  it.each([
    ["a body that does not match the contract", () => Response.json({ status: "?" })],
    ["an HTML error page", () => new Response("<h1>Bad gateway</h1>", { status: 502 })],
  ])("reports %s as an invalid response", async (_name, response) => {
    stubFetch(() => Promise.resolve(response()));
    await expect(client.request(healthEndpoint)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("reports a failed connection as a network error", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(client.request(healthEndpoint)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });

  it("does not turn a cancelled request into an API error", async () => {
    const controller = new AbortController();
    controller.abort();
    stubFetch(() => Promise.reject(new DOMException("Aborted", "AbortError")));
    await expect(
      client.request(healthEndpoint, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
