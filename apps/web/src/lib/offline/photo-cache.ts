import type { Photo } from "@przepisy/shared";
import { photoAddress } from "../photos";
import { isStorageFull } from "./storage-space";

/*
 * Photographs for the time without a connection: one copy of each, large enough for the page of a
 * recipe. public/service-worker.js reads them from here, and the name and the addresses have to be
 * the same there. Nobody else writes private answers into a cache.
 */

const CACHE = "photographs-1";

/** Wide enough for a phone and for the cards of a tablet. */
const DISH_WIDTH = 960;

/** The address in the cache. The image changes when the photograph is turned. */
const keyOf = (photoId: string, imageUrl: string) =>
  `${photoAddress(`/photos/${photoId}`)}?image=${imageUrl.split("/").at(-1)}`;

export type WantedPhoto = { key: string; url: string };

/** The copy of a photograph that is kept: of an original only the small one. */
export function wantedPhoto({ id, role, images }: Photo): WantedPhoto {
  const image =
    role === "DISH"
      ? (images.findLast(({ width }) => width <= DISH_WIDTH) ?? images[0]!)
      : images[0]!;
  return { key: keyOf(id, image.url), url: photoAddress(image.url) };
}

/** Without a service worker, nothing could show the photographs later. */
export const canKeepPhotos = () => "caches" in window && "serviceWorker" in navigator;

export async function keptPhotos(): Promise<Set<string>> {
  const requests = await (await caches.open(CACHE)).keys();
  return new Set(
    requests.map(({ url }) => {
      const { pathname, search } = new URL(url);
      return pathname + search;
    }),
  );
}

/** Loads a photograph and keeps it. False when the storage is full. */
export async function keepPhoto(
  { key, url }: WantedPhoto,
  signal: AbortSignal,
): Promise<boolean> {
  const response = await fetch(url, { signal });
  // Lets the caller stop when access has ended or there were too many requests.
  if (!response.ok) throw new PhotoError(response.status);
  const image = await response.blob();
  signal.throwIfAborted();
  try {
    // Only the picture, without the headers of the answer.
    const copy = new Response(image, { headers: { "content-type": image.type } });
    await (await caches.open(CACHE)).put(key, copy);
    return true;
  } catch (error) {
    if (isStorageFull(error)) return false;
    throw error;
  }
}

export class PhotoError extends Error {
  constructor(readonly status: number) {
    super(`The photograph answered with ${status}`);
  }
}

export async function dropPhotos(keys: Iterable<string>) {
  const cache = await caches.open(CACHE);
  await Promise.all([...keys].map((key) => cache.delete(key)));
}

export async function dropAllPhotos() {
  if ("caches" in window) await caches.delete(CACHE);
}
