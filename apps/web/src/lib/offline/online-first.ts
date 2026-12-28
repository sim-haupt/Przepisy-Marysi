import { ApiError } from "../api/client";
import { checkConnection, getConnection } from "./connection";

/** After this time, the copy on the device is shown, if there is one. */
const PATIENCE_MS = 6_000;
const PAUSE_MS = 700;

/**
 * True when the cookbook could not be reached at all, or its server could not work. False when it
 * has answered and refused.
 */
export function isUnreachable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const { code, details } = error;
  return (
    code === "NETWORK_ERROR" ||
    code === "NEEDS_CONNECTION" ||
    code === "DATABASE_UNAVAILABLE" ||
    // Something between the browser and the API has answered.
    details.isForeign === true
  );
}

const pause = (ms: number) =>
  new Promise<null>((resolve) => setTimeout(resolve, ms, null));

/**
 * Asks the API, and answers from the copy on this device when that is not possible. With a
 * connection, the API always decides. `readCopy` returns null when there is no copy.
 */
export async function onlineFirst<T>(
  request: () => Promise<T>,
  readCopy: () => Promise<T | null>,
): Promise<T> {
  const copyOr = async (otherwise: () => Promise<T>) => {
    const copy = await readCopy().catch(() => null);
    return copy === null ? otherwise() : copy;
  };
  if (getConnection() !== "online") return copyOr(request);

  const asked = request().catch(async (error: unknown) => {
    if (!isUnreachable(error)) throw error;
    // One lost answer does not mean that there is no connection.
    await checkConnection();
    if (getConnection() !== "online") return copyOr(() => Promise.reject(error as Error));
    await pause(PAUSE_MS);
    return request().catch((again: unknown) =>
      isUnreachable(again)
        ? copyOr(() => Promise.reject(again as Error))
        : Promise.reject(again as Error),
    );
  });
  // Someone who left the page does not wait for this any more.
  asked.catch(() => undefined);
  const answer = await Promise.race([
    asked.then((value) => ({ value })),
    pause(PATIENCE_MS),
  ]);
  return answer ? answer.value : copyOr(() => asked);
}
