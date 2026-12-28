import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const worker = readFileSync("public/service-worker.js", "utf8");

it("keeps every page of the cookbook for the time without a connection", () => {
  const list = /const PAGES = \[(.*?)\];/s.exec(worker)![1]!;
  const kept = [...list.matchAll(/["`](\/.*?)["`]/g)].map(([, path]) =>
    path!.replace(/\$\{\w+\}/g, "*"),
  );
  const pages = readdirSync("src/app/(private)", { recursive: true, encoding: "utf8" })
    .filter((file) => /(?:^|\/)page\.tsx$/.test(file))
    .map((file) => `/${file.replace(/\/?page\.tsx$/, "")}`.replace(/\[\w+\]/g, "*"));
  expect(kept.toSorted()).toEqual(pages.toSorted());
});

it("uses the same cache for photographs as the page", () => {
  const page = readFileSync("src/lib/offline/photo-cache.ts", "utf8");
  const name = /CACHE = "(photographs-\d+)"/;
  expect(name.exec(worker)![1]).toBe(name.exec(page)![1]);
});
