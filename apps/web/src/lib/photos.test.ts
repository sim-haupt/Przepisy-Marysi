import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "./api/client";
import { canRetryUpload, uploadPhoto } from "./photos";

const photo = {
  id: "0198f1f4-0000-7000-8000-000000000001",
  role: "ORIGINAL",
  rotation: 0,
  images: [{ url: "/photos/1/images/1", width: 30, height: 40 }],
  originalUrl: "/photos/1/original",
};
type Answer = { status: number; body: unknown } | "offline";

/** jsdom cannot send files to a server, so this plays the network. */
let answers: Answer[] = [];
let sent = 0;
class FakeRequest {
  upload: { onprogress?: (event: object) => void } = {};
  status = 0;
  responseText = "";
  timeout = 0;
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  onloadend?: () => void;
  open() {}
  setRequestHeader() {}
  abort() {
    this.onabort?.();
  }
  send(file: Blob) {
    sent += 1;
    const answer = answers.shift();
    if (!answer) return;
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded: file.size,
      total: file.size,
    });
    if (answer === "offline") this.onerror?.();
    else {
      this.status = answer.status;
      this.responseText = JSON.stringify(answer.body);
      this.onload?.();
    }
    this.onloadend?.();
  }
}

beforeEach(() => {
  sent = 0;
  vi.useFakeTimers();
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  // Only the uploads fail. The cookbook can be reached.
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({})));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const upload = (signal = new AbortController().signal, onProgress = vi.fn()) =>
  uploadPhoto(new Blob(["abc"]), "ORIGINAL", { signal, onProgress });

it("reports progress and returns the stored photograph", async () => {
  answers = [{ status: 201, body: photo }];
  const onProgress = vi.fn();
  await expect(upload(undefined, onProgress)).resolves.toEqual(photo);
  expect(onProgress).toHaveBeenLastCalledWith(1);
});

it("tries again by itself after a lost connection", async () => {
  answers = ["offline", "offline", { status: 201, body: photo }];
  const result = upload();
  await vi.runAllTimersAsync();
  await expect(result).resolves.toEqual(photo);
  expect(sent).toBe(3);
});

it("gives up after three attempts, and then the user can try again", async () => {
  answers = ["offline", "offline", "offline"];
  const result = upload().catch((error: unknown) => error);
  await vi.runAllTimersAsync();
  const error = await result;
  expect(error).toMatchObject({ code: "NETWORK_ERROR" });
  expect(canRetryUpload(error)).toBe(true);
  expect(sent).toBe(3);
});

it("does not send a file again that the API has refused", async () => {
  const body = { error: { code: "PHOTO_UNSUPPORTED", message: "No", requestId: "r" } };
  answers = [{ status: 415, body }];
  const error = await upload().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(ApiError);
  expect(canRetryUpload(error)).toBe(false);
  expect(sent).toBe(1);
});

it("stops when the user removes the photograph", async () => {
  answers = ["offline"];
  const stop = new AbortController();
  const result = upload(stop.signal).catch((error: unknown) => error);
  stop.abort();
  await vi.runAllTimersAsync();
  expect(await result).toBeDefined();
  expect(sent).toBe(1);
});
