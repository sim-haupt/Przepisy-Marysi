/*
 * Opens the cookbook without a connection. It keeps two things:
 *
 * - The app: the empty pages with their scripts, styles and fonts. They are the same for
 *   everyone and hold nothing private.
 * - Photographs, which src/lib/offline/photo-cache.ts puts into a cache. This file only reads
 *   them.
 *
 * Answers of the API with recipes never pass through here. The pages read them from IndexedDB.
 * With a connection, everything comes from the network as if this file did not exist, except for
 * files whose address names their content.
 *
 * It also shows the notification when a kitchen timer is up, which the API sends.
 *
 * It is plain JavaScript, because browsers load it as it is. docs/OFFLINE.md explains the rest.
 */

/** Names one build of the app. The page adds it to the address, so every build has its own. */
const VERSION = new URL(self.location.href).searchParams.get("v") ?? "unknown";
const APP_PREFIX = "app-";
const APP_CACHE = APP_PREFIX + VERSION;
/** The same name as in src/lib/offline/photo-cache.ts. */
const PHOTO_CACHE = "photographs-1";

/**
 * Pages of recipes and imports differ only in the id inside them. One of each is kept with these
 * ids, and they are replaced by the real ones when the page is opened.
 */
const SAMPLE_IDS = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
];
const [ID, OTHER_ID] = SAMPLE_IDS;
const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;

/** Every page in src/app/(private). A test compares this list with the folder. */
const PAGES = [
  "/",
  "/dodaj",
  `/dodaj/odczyt/${ID}`,
  `/dodaj/odczyt/${ID}/przepis/${OTHER_ID}`,
  "/dodaj/recznie",
  "/dodaj/tekst",
  "/dodaj/zdjecia",
  `/przepisy/${ID}`,
  `/przepisy/${ID}/popraw`,
  "/ulubione",
  "/wiecej",
  "/wiecej/bez-internetu",
  "/wiecej/kategorie",
  "/wiecej/kopia-zapasowa",
  "/wiecej/kopia-zapasowa/przywroc",
  "/wiecej/kosz",
  "/wiecej/tagi",
  "/wiecej/wyglad",
  "/wiecej/zdjecia",
];

/** How long a page may take before the kept one is shown instead. */
const PATIENCE_MS = 5_000;

/*
 * Each page exists twice: as a document, and as the data that Next.js loads when a link is
 * pressed. The second one is kept under the same address with this mark.
 */
const DATA_MARK = "?data";

// --- Keeping a build --------------------------------------------------------

self.addEventListener("install", (event) => {
  // The new build works beside the older one, so it need not wait until all tabs are closed.
  event.waitUntil(keepApp().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOldBuilds().then(() => self.clients.claim()));
});

async function keepApp() {
  try {
    const cache = await caches.open(APP_CACHE);
    const texts = await Promise.all(PAGES.map((path) => keepPage(cache, path)));
    const files = new Set(texts.flat().flatMap(filesIn));
    await Promise.all([...files].map((path) => keepFile(cache, path)));
  } catch (error) {
    // Half a build is of no use. The browser tries again at the next visit.
    await caches.delete(APP_CACHE);
    throw error;
  }
}

async function load(path, options = {}) {
  const response = await fetch(path, { cache: "no-cache", ...options });
  if (!response.ok) throw new Error(`${path} answered with ${response.status}`);
  return response;
}

async function keepPage(cache, path) {
  const kinds = [
    { address: path, options: {}, key: path },
    {
      address: `${path}?_rsc`,
      options: { headers: { RSC: "1" } },
      key: path + DATA_MARK,
    },
  ];
  return Promise.all(
    kinds.map(async ({ address, options, key }) => {
      const response = await load(address, options);
      const text = await response.text();
      const headers = { "content-type": response.headers.get("content-type") ?? "" };
      await cache.put(key, new Response(text, { headers }));
      return text;
    }),
  );
}

/** Scripts, styles, fonts and the icon that a page names. */
const filesIn = (text) =>
  text.match(/\/(?:_next\/static\/[\w./~%-]+|icon\.png\?[\w.-]+)/g) ?? [];

async function keepFile(cache, path) {
  // The address of a file changes with its content, so the last build may have it already.
  const response = (await caches.match(path)) ?? (await load(path));
  await cache.put(path, response.clone());
  if (path.endsWith(".js")) {
    // Pages draw the logo only after they start, so its address stands only in a script.
    const pictures = (await response.text()).match(/\/_next\/static\/media\/[\w.~-]+/g);
    await Promise.all([...new Set(pictures)].map((name) => keepFile(cache, name)));
  }
  if (!path.endsWith(".css")) return;
  const names = (await response.text()).matchAll(/url\(["']?([^"')]+)["']?\)/g);
  const base = new URL(path, self.location.origin);
  const fonts = [...names]
    .map(([, name]) => new URL(name, base))
    .filter(({ origin, protocol }) => protocol !== "data:" && origin === base.origin);
  await Promise.all(fonts.map(({ pathname }) => keepFile(cache, pathname)));
}

async function removeOldBuilds() {
  const builds = (await caches.keys()).filter((name) => name.startsWith(APP_PREFIX));
  // A tab that is still open can need a file of the build before.
  const before = builds.filter((name) => name !== APP_CACHE).at(-1);
  const old = builds.filter((name) => name !== APP_CACHE && name !== before);
  await Promise.all(old.map((name) => caches.delete(name)));
}

// --- Timers -----------------------------------------------------------------

/* iPhones and iPads since version 18.4 read the same message themselves and do not ask here. */
self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data.json().notification;
  } catch {
    // Every message must show something, or the browser stops them all.
  }
  const {
    title = "Czas minął",
    body = "",
    tag = "timer",
    navigate = "/",
  } = message ?? {};
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      lang: "pl",
      icon: "/icon.png",
      // The same timer can end twice, when time was added.
      renotify: true,
      requireInteraction: true,
      data: { url: navigate },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openCookbook(event.notification.data?.url ?? "/"));
});

/** An open cookbook stays on its page, which shows the timer, too. A form there is not lost. */
async function openCookbook(url) {
  const windows = await self.clients.matchAll({ type: "window" });
  if (windows.length > 0) return windows[0].focus();
  return self.clients.openWindow(url);
}

// --- Answering --------------------------------------------------------------

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    const photo = /^\/api\/photos\/([^/]+)\/images\/([^/]+)$/.exec(url.pathname);
    // Everything else of the API stays between the page and the network.
    if (photo) event.respondWith(answerPhoto(request, photo[1], photo[2]));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.png") {
    event.respondWith(answerFile(request));
    return;
  }
  // These links need the network, and their pages must never be replaced by another one.
  if (url.pathname === "/aktywacja" || url.pathname === "/dostep") return;
  if (request.mode === "navigate") {
    event.respondWith(answerPage(request, url.pathname, ""));
    return;
  }
  const isData = request.headers.get("RSC") === "1";
  // Next.js asks for some data ahead, and does without it when that fails.
  const isAhead =
    request.headers.has("Next-Router-Prefetch") ||
    request.headers.has("Next-Router-Segment-Prefetch");
  if (isData && !isAhead) {
    event.respondWith(answerPage(request, url.pathname, DATA_MARK));
  }
});

async function answerFile(request) {
  return (await caches.match(request)) ?? fetch(request);
}

/** From the network, and the kept page when that fails or takes too long. */
async function answerPage(request, pathname, mark) {
  const network = fetch(request);
  const kept = await keptPage(pathname, mark);
  if (!kept) {
    if (mark) return network;
    // An address that does not exist, or only in a newer build.
    return network.catch(() => Response.redirect("/"));
  }
  network.catch(() => undefined);
  const answer = await Promise.race([
    network.catch(() => null),
    new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, null)),
  ]);
  return answer && answer.status < 500 ? answer : kept;
}

async function keptPage(pathname, mark) {
  const ids = [];
  const path = pathname.replace(UUID, (id) => {
    ids.push(id);
    return SAMPLE_IDS[ids.length - 1] ?? id;
  });
  const cache = await caches.open(APP_CACHE);
  const response = await cache.match(path + mark);
  if (!response || ids.length === 0) return response;
  const text = ids.reduce(
    (text, id, index) => text.replaceAll(SAMPLE_IDS[index], id),
    await response.text(),
  );
  return new Response(text, { headers: response.headers });
}

async function answerPhoto(request, photoId, imageId) {
  const cache = await caches.open(PHOTO_CACHE);
  const address = `/api/photos/${photoId}`;
  const exact = await cache.match(`${address}?image=${imageId}`);
  if (exact) return exact;
  // Only one size of each photograph is kept. It is better than none.
  const other = () => cache.match(address, { ignoreSearch: true });
  try {
    const response = await fetch(request);
    return response.status < 500 ? response : ((await other()) ?? response);
  } catch (error) {
    const kept = await other();
    if (kept) return kept;
    throw error;
  }
}
