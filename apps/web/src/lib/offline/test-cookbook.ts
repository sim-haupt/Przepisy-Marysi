import type { CopiedRecipe } from "@przepisy/shared";
import { vi } from "vitest";

/* For tests: a cookbook behind a fake `fetch`, and a fake Cache Storage, which jsdom lacks. */

const id = (number: number) =>
  `0198f1f4-0000-7000-8000-${String(number).padStart(12, "0")}`;

export const testRecipe = (
  number: number,
  change: Partial<CopiedRecipe> = {},
): CopiedRecipe => ({
  id: id(number),
  version: 1,
  name: `Przepis ${number}`,
  isFavourite: false,
  categoryIds: [],
  categories: [],
  tags: [],
  ingredientGroups: [
    {
      id: id(800 + number),
      name: null,
      ingredients: [{ id: id(900 + number), text: "2 jajka" }],
    },
  ],
  steps: [{ id: id(700 + number), text: "Upiecz." }],
  tips: [],
  personalNotes: null,
  dishPhoto: null,
  originalPhotos: [],
  createdAt: `2026-01-01T00:00:${String(number).padStart(2, "0")}.000Z`,
  ...change,
});

export const testPhoto = (number: number, role: "DISH" | "ORIGINAL") => ({
  id: id(number),
  role,
  rotation: 0 as const,
  images: [480, 960, 1600].map((width) => ({
    url: `/photos/${id(number)}/images/${width}`,
    width,
    height: width,
  })),
  originalUrl: `/photos/${id(number)}/original`,
});

const refusal = (status: number, code: string) =>
  Response.json({ error: { code, message: code, requestId: "1" } }, { status });

export class TestCookbook {
  recipes: CopiedRecipe[] = [];
  isReachable = true;
  isAuthorized = true;
  /** Paths of all requests that arrived. */
  asked: string[] = [];
  /** Runs before an answer. Returning a response replaces the answer. */
  intercept?: (path: string, init: RequestInit) => Response | undefined;

  constructor() {
    vi.stubGlobal("fetch", (address: string, init: RequestInit = {}) =>
      Promise.resolve().then(() => this.answer(address, init)),
    );
  }

  private answer(address: string, init: RequestInit): Response {
    init.signal?.throwIfAborted();
    if (!this.isReachable) throw new TypeError("Failed to fetch");
    const url = new URL(address, "http://web.test");
    const path = url.pathname.replace("/api", "");
    this.asked.push(`${init.method ?? "GET"} ${path}`);
    if (!this.isAuthorized) return refusal(401, "DEVICE_NOT_AUTHORIZED");
    const special = this.intercept?.(path, init);
    if (special) return special;

    const labels = { categories: [], tags: [] };
    if (path === "/device-session") return Response.json({ status: "authorized" });
    if (path === "/categories" || path === "/tags") return Response.json(labels);
    if (path === "/offline-copy") {
      const recipes = this.recipes.map(({ id, version }) => ({ id, version }));
      return Response.json({ recipes, ...labels });
    }
    if (path === "/offline-copy/recipes") {
      const ids = url.searchParams.getAll("id");
      return Response.json({ recipes: this.recipes.filter((r) => ids.includes(r.id)) });
    }
    if (path.includes("/images/")) {
      return new Response("picture", { headers: { "content-type": "image/webp" } });
    }
    const one = /^\/recipes\/([^/]+)$/.exec(path)?.[1];
    const recipe = this.recipes.find((recipe) => recipe.id === one);
    return recipe ? Response.json(recipe) : refusal(404, "NOT_FOUND");
  }
}

export const refuse = refusal;

/** Holds photographs. `room` is how many more it takes before it is full. */
export function stubCaches(room = Infinity) {
  const stored = new Map<string, Response>();
  const cache = {
    keys: () =>
      Promise.resolve(
        [...stored.keys()].map((key) => ({ url: `http://web.test${key}` })),
      ),
    put: (key: string, response: Response) => {
      if (stored.size >= room) {
        return Promise.reject(new DOMException("Full", "QuotaExceededError"));
      }
      stored.set(key, response);
      return Promise.resolve();
    },
    delete: (key: string) => Promise.resolve(stored.delete(key)),
  };
  vi.stubGlobal("caches", {
    open: () => Promise.resolve(cache),
    delete: () => {
      stored.clear();
      return Promise.resolve(true);
    },
  });
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), { serviceWorker: {} }),
  );
  return stored;
}
