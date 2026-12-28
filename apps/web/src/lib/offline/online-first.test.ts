import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { checkConnection, getConnection, watchConnection } from "./connection";
import { onlineFirst } from "./online-first";
import { TestCookbook } from "./test-cookbook";

let cookbook: TestCookbook;
beforeEach(async () => {
  cookbook = new TestCookbook();
  await checkConnection();
});

const copy = () => Promise.resolve("copy");
const fail = (code: ConstructorParameters<typeof ApiError>[0], status?: number) => () =>
  Promise.reject(new ApiError(code, { status }));

it("prefers the cookbook, and does not read the copy", async () => {
  const readCopy = vi.fn(copy);
  await expect(onlineFirst(() => Promise.resolve("new"), readCopy)).resolves.toBe("new");
  expect(readCopy).not.toHaveBeenCalled();
});

it("answers from the copy without a connection, and asks no more", async () => {
  cookbook.isReachable = false;
  await expect(onlineFirst(fail("NETWORK_ERROR"), copy)).resolves.toBe("copy");
  expect(getConnection()).toBe("offline");
  const request = vi.fn(copy);
  await onlineFirst(request, copy);
  expect(request).not.toHaveBeenCalled();
});

it("reports the failure when there is no copy", async () => {
  cookbook.isReachable = false;
  await expect(
    onlineFirst(fail("NETWORK_ERROR"), () => Promise.resolve(null)),
  ).rejects.toMatchObject({ code: "NETWORK_ERROR" });
});

it("never hides a refusal behind the copy", async () => {
  for (const [code, status] of [
    ["DEVICE_NOT_AUTHORIZED", 401],
    ["NOT_FOUND", 404],
  ] as const) {
    await expect(onlineFirst(fail(code, status), copy)).rejects.toMatchObject({ code });
  }
});

it("tries again after one lost answer", async () => {
  const request = vi
    .fn<() => Promise<string>>()
    .mockImplementationOnce(fail("NETWORK_ERROR"))
    .mockResolvedValueOnce("new");
  await expect(onlineFirst(request, copy)).resolves.toBe("new");
});

it("does not wait long for a weak connection", async () => {
  vi.useFakeTimers();
  const answer = onlineFirst(() => new Promise<string>(() => undefined), copy);
  await vi.advanceTimersByTimeAsync(6_000);
  await expect(answer).resolves.toBe("copy");
  vi.useRealTimers();
});

it("is not fooled by the sign-in page of a Wi-Fi", async () => {
  cookbook.intercept = () =>
    new Response("<html>Zaloguj</html>", { headers: { "content-type": "text/html" } });
  const request = () =>
    Promise.reject(new ApiError("INVALID_RESPONSE", { isForeign: true }));
  await expect(onlineFirst(request, copy)).resolves.toBe("copy");
  expect(getConnection()).toBe("offline");
});

it("does not believe an answer from before the connection was lost", async () => {
  const stop = watchConnection();
  const asked = checkConnection();
  // The first answer is on its way already.
  cookbook.intercept = () => {
    cookbook.intercept = undefined;
    window.dispatchEvent(new Event("offline"));
    cookbook.isReachable = false;
    return undefined;
  };
  await asked;
  expect(getConnection()).toBe("offline");
  stop();
});
