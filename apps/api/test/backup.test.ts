import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type BackedUpRecipe, createNames, FOLDERS, PATHS } from "../src/backup/format";
import { indexPage, recipePage } from "../src/backup/pages";
import { BackupRefusedError, readBackup } from "../src/backup/read-backup";
import { type Files, forge, pack, replaceBytes } from "./zip";

/* What a hostile archive could try. Nothing here needs a database or a storage. */

const recipe: BackedUpRecipe = {
  id: "0193fa3e-1111-7000-8000-000000000001",
  status: "PUBLISHED",
  name: "Żurek",
  isFavourite: false,
  createdAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-03T10:00:00.000Z",
  deletedAt: null,
  version: 1,
  categories: ["Zupy"],
  tags: [],
  ingredientGroups: [
    {
      id: "0193fa3e-1111-7000-8000-000000000002",
      name: null,
      ingredients: [{ id: "0193fa3e-1111-7000-8000-000000000003", text: "zakwas" }],
    },
  ],
  steps: [{ id: "0193fa3e-1111-7000-8000-000000000004", text: "Gotować." }],
  tips: [],
  personalNotes: null,
  dishPhoto: null,
  originalPhotos: [],
};

const DATA = `${FOLDERS.data}/zurek.json`;
const PAGE = "przepisy/zurek.html";

const valid: Files = forge(
  new Map([
    [
      PATHS.manifest,
      Buffer.from(
        JSON.stringify({
          format: "przepisy-marysi-backup",
          formatVersion: 1,
          createdAt: "2026-02-01T10:00:00.000Z",
          counts: {
            recipes: 1,
            trashedRecipes: 0,
            photographs: 0,
            missingPhotographs: 0,
            categories: 1,
            tags: 0,
          },
          files: [],
        }),
      ),
    ],
  ]),
  {
    [PATHS.labels]: Buffer.from('{"categories":["Zupy"],"tags":[]}'),
    [DATA]: Buffer.from(JSON.stringify(recipe)),
    [PAGE]: Buffer.from("<script>alert(1)</script>"),
  },
);

let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "przepisy-test-"));
});
afterAll(() => rm(folder, { recursive: true }));

async function read(archive: Buffer) {
  const file = join(folder, "backup.zip");
  await writeFile(file, archive);
  try {
    const backup = await readBackup(file, {
      maxPhotoBytes: 1024,
      onProgress: () => undefined,
      signal: new AbortController().signal,
    });
    backup.close();
    return backup;
  } catch (error) {
    if (error instanceof BackupRefusedError) return error.reason;
    throw error;
  }
}

describe("reading an archive", () => {
  it("returns the recipes of a good one, and never its pages", async () => {
    expect(await read(await pack(valid))).toMatchObject({
      recipes: [recipe],
      labels: { categories: ["Zupy"], tags: [] },
      problems: [],
    });
  });

  it("refuses names that lead out of the archive", async () => {
    const archive = await pack(valid);
    for (const name of [
      "../../../zurek.html",
      "/rzepisy/zurek.html",
      "C:/episy/zurek.html",
    ]) {
      expect(await read(replaceBytes(archive, PAGE, name))).toBe("unsafe");
    }
    expect(await read(replaceBytes(archive, PAGE, "..\\..\\..\\zurek.html"))).toBe(
      "unsafe",
    );
  });

  it("refuses links and a name that comes twice", async () => {
    expect(await read(await pack(valid, { mode: 0o120777 }))).toBe("unsafe");
    const twice = new Map([...valid, ["przepisy/zurez.html", Buffer.from("x")]]);
    const archive = replaceBytes(await pack(twice), "przepisy/zurez.html", PAGE);
    expect(await read(archive)).toBe("unexpected-file");
  });

  it("does not unpack a small file that becomes a huge one", async () => {
    const bomb = forge(valid, { [DATA]: Buffer.alloc(40 * 1024 * 1024, 32) });
    const archive = await pack(bomb, { compress: true });
    expect(archive.length).toBeLessThan(100_000);
    expect(await read(archive)).toMatchObject({
      recipes: [],
      problems: [{ kind: "recipe-damaged" }],
    });
    // Also when the archive lies about the size.
    const size = Buffer.alloc(4);
    size.writeUInt32LE(40 * 1024 * 1024);
    const small = Buffer.alloc(4);
    small.writeUInt32LE(1000);
    const lying = replaceBytes(
      archive,
      size.toString("latin1"),
      small.toString("latin1"),
    );
    expect(await read(lying)).toMatchObject({
      recipes: [],
      problems: [{ kind: "recipe-damaged" }],
    });
  });

  it("refuses a manifest that names something else", async () => {
    for (const path of ["../../etc/passwd", "przepisy/a.exe", "przepisy/a.html/b"]) {
      const changed = forge(valid, { [path]: Buffer.from("x") });
      changed.delete(path);
      expect(await read(await pack(changed))).toBe("invalid-manifest");
    }
  });
});

describe("the pages", () => {
  const sneaky = `</title><script>alert("1")</script>'`;
  const none = { dish: null, originals: [] };

  it("show everything that was written as text", () => {
    const page = recipePage(
      {
        ...recipe,
        name: sneaky,
        categories: [sneaky],
        tags: [sneaky],
        personalNotes: sneaky,
        tips: [{ id: recipe.id, text: sneaky }],
        steps: [{ id: recipe.id, text: sneaky }],
        ingredientGroups: [
          { id: recipe.id, name: sneaky, ingredients: [{ id: recipe.id, text: sneaky }] },
        ],
      },
      { dish: { view: "zdjecia/a.webp", file: null }, originals: [] },
    );
    expect(page).not.toContain("<script");
    expect(page).not.toContain(`alert("`);
    const index = indexPage(recipe.createdAt, [{ title: sneaky, path: "a.html" }], []);
    expect(index).not.toContain("<script");
  });

  it("need nothing from the internet", () => {
    const page = recipePage(recipe, none);
    expect(page).not.toMatch(/https?:|<link|<script/);
    expect(page).toContain('<html lang="pl">');
    expect(page).toContain("zakwas");
  });
});

it("gives files readable names that differ", () => {
  const name = createNames();
  expect(
    ["Żółta łódź!", "żółta-łódź", "🍰", "../../x", "a".repeat(100)].map(name),
  ).toEqual(["zolta-lodz", "zolta-lodz-2", "przepis", "x", "a".repeat(60)]);
});
