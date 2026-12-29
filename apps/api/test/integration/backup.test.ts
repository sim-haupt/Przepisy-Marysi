import {
  createCategory,
  createRecipe,
  createSetupToken,
  createTag,
  getRecipe,
  readCookbook,
  setFavourite,
  moveRecipeToTrash,
  updateRecipe,
} from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  type BackupReport,
  backupEndpoint,
  type Photo,
  photoSchema,
  type Restoration,
  restorationSchema,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { type BackedUpRecipe, FOLDERS, PATHS, PHOTO_FILE } from "../../src/backup/format";
import { createRestorationService } from "../../src/backup/restoration-service";
import { maintain } from "../../src/maintenance";
import { createPhotoService } from "../../src/photos/photo-service";
import type { FileStorage } from "../../src/storage";
import { editManifest, type Files, forge, pack, sha256, unpack } from "../zip";
import { useTestStorage } from "./test-storage";

const ORIGIN = "https://przepisy.example";
const PART = 4 * 1024 * 1024;

/** A whole cookbook with a database and a storage that nobody else uses. */
function useCookbook() {
  const db = useTestDatabase();
  const storage = useTestStorage();
  const errors: unknown[] = [];
  /** Can be made to fail in the middle. */
  const files: FileStorage = { ...storage.files };
  const photos = createPhotoServiceLater();
  let app: FastifyInstance;
  let cookies: Record<string, string>;

  function createPhotoServiceLater() {
    let service: ReturnType<typeof createPhotoService>;
    return () =>
      (service ??= createPhotoService({
        client: db.client,
        storage: files,
        maxPixels: 4_000_000,
      }));
  }

  beforeAll(async () => {
    app = await buildApp({
      env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 5 },
      database: { client: db.client, ping: () => Promise.resolve() },
      photos: photos(),
      restoration: createRestorationService({
        client: db.client,
        photos: photos(),
        maxBytes: 50 * 1024 * 1024,
        maxPhotoBytes: 5 * 1024 * 1024,
        onError: (error) => void errors.push(error),
      }),
      logger: false,
    });
    const { token } = await createSetupToken(db.client, "Tablet");
    const response = await app.inject({
      method: "POST",
      url: "/device-session",
      headers: { origin: ORIGIN },
      payload: { token },
    });
    cookies = Object.fromEntries(
      response.cookies.map(({ name, value }) => [name, value]),
    );
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    errors.length = 0;
    Object.assign(files, storage.files);
    await db.client.recipe.deleteMany();
    await db.client.category.deleteMany();
    await db.client.tag.deleteMany();
    await db.client.mediaAsset.deleteMany();
    await db.client.looseFile.deleteMany();
    for (const key of await storage.list()) await storage.files.remove(key);
  });

  const get = (url: string) => app.inject({ url, cookies });
  const send = (method: "POST" | "DELETE", url: string, payload?: object) =>
    app.inject({
      method,
      url,
      cookies,
      headers: { origin: ORIGIN },
      ...(payload && { payload }),
    });
  const sendPart = (id: string, offset: number, payload: Buffer) =>
    app.inject({
      method: "PUT",
      url: `/restoration/${id}/file?offset=${offset}`,
      cookies,
      headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
      payload,
    });

  async function upload(file: Buffer, role: "DISH" | "ORIGINAL"): Promise<Photo> {
    const response = await app.inject({
      method: "POST",
      url: `/photos?role=${role}`,
      cookies,
      headers: { origin: ORIGIN, "content-type": "image/png" },
      payload: file,
    });
    return photoSchema.parse(response.json());
  }

  async function backup(): Promise<Buffer> {
    const response = await get("/backup/file");
    expect(response.statusCode).toBe(200);
    expect(Number(response.headers["content-length"])).toBe(response.rawPayload.length);
    return response.rawPayload;
  }

  type State = Restoration["state"];
  /** Waits until the API has finished what it is doing. */
  async function settled(): Promise<State> {
    for (;;) {
      const { restoration } = (await get("/restoration")).json<{
        restoration: Restoration;
      }>();
      const { state } = restorationSchema.parse(restoration);
      if (state.step !== "checking" && state.step !== "restoring") return state;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  async function check(archive: Buffer): Promise<{ id: string; state: State }> {
    const begun = await send("POST", "/restoration", { byteSize: archive.length });
    const { id } = restorationSchema.parse(begun.json());
    for (let offset = 0; offset < archive.length; offset += PART) {
      const response = await sendPart(
        id,
        offset,
        archive.subarray(offset, offset + PART),
      );
      expect(response.statusCode).toBe(200);
    }
    return { id, state: await settled() };
  }

  async function examine(archive: Buffer): Promise<{ id: string; report: BackupReport }> {
    const { id, state } = await check(archive);
    if (state.step !== "ready") throw new Error(JSON.stringify([state, errors]));
    return { id, report: state.report };
  }

  async function restore(id: string, similar: "skip" | "add" = "skip"): Promise<State> {
    const response = await send("POST", `/restoration/${id}/start`, { similar });
    expect(response.statusCode).toBe(200);
    return settled();
  }

  return {
    db,
    storage,
    files,
    errors,
    photos,
    get,
    send,
    sendPart,
    upload,
    backup,
    check,
    examine,
    restore,
    app: () => app,
  };
}

type Cookbook = ReturnType<typeof useCookbook>;

const source = useCookbook();
const target = useCookbook();

let shade = 0;
/** A picture that no other test has. Noise makes it a file of some size. */
function picture(width = 120, height = 80): Promise<Buffer> {
  shade += 1;
  const noise = Buffer.alloc(width * height * 3, 0).map(
    (_, i) => (i * 31 + shade * 7 + ((i * i) % 97)) % 256,
  );
  return sharp(noise, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

type Shown = Awaited<ReturnType<typeof readCookbook>>["recipes"][number];
const lines = (rows: { id: string; text: string }[]) =>
  rows.map(({ id, text }) => [id, text]);
const picturesOf = (photo: Shown["originalPhotos"][number] | null) =>
  photo && [photo.sha256, photo.role, photo.rotation, photo.origin, photo.width];

/** Everything about a recipe that has to survive, with the relations. */
const everything = (recipe: Shown) => ({
  id: recipe.id,
  status: recipe.status,
  name: recipe.name,
  personalNotes: recipe.personalNotes,
  isFavourite: recipe.isFavourite,
  createdAt: recipe.createdAt,
  updatedAt: recipe.updatedAt,
  isInTrash: recipe.deletedAt !== null,
  categories: recipe.categories.map(({ name }) => name),
  tags: recipe.tags.map(({ name }) => name),
  groups: recipe.ingredientGroups.map(({ id, name, ingredients }) => [
    id,
    name,
    lines(ingredients),
  ]),
  steps: lines(recipe.steps),
  tips: lines(recipe.tips),
  dishPhoto: picturesOf(recipe.dishPhoto),
  originalPhotos: recipe.originalPhotos.map(picturesOf),
});

async function snapshot({ db }: Cookbook) {
  const { recipes, categories, tags } = await readCookbook(db.client);
  return {
    recipes: recipes.map(everything).toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    categories: categories.map(({ name }) => name),
    tags: tags.map(({ name }) => name),
  };
}

const dataOf = (files: Files, name: string): [string, BackedUpRecipe] => {
  for (const [path, data] of files) {
    if (!path.startsWith(FOLDERS.data)) continue;
    const recipe = JSON.parse(data.toString()) as BackedUpRecipe;
    if (recipe.name === name) return [path, recipe];
  }
  throw new Error(`No recipe ${name}`);
};
const json = (value: unknown) => Buffer.from(JSON.stringify(value));

/** Three recipes that share photographs and labels, one of them in the trash. */
async function fill(cookbook: Cookbook) {
  const { db } = cookbook;
  const uploaded = {
    dish: await picture(),
    page1: await picture(),
    page2: await picture(),
    shared: await picture(),
  };
  const photo = {
    dish: await cookbook.upload(uploaded.dish, "DISH"),
    page1: await cookbook.upload(uploaded.page1, "ORIGINAL"),
    page2: await cookbook.upload(uploaded.page2, "ORIGINAL"),
    shared: await cookbook.upload(uploaded.shared, "ORIGINAL"),
  };
  await cookbook.photos().rotate(photo.page2.id, 90);
  // The order of the categories is the user's own.
  const [soups, cakes, unused] = [
    await createCategory(db.client, "Zupy"),
    await createCategory(db.client, "Ciasta świąteczne"),
    await createCategory(db.client, "Bez przepisów"),
  ];
  const [granny, quick] = [
    await createTag(db.client, "Od babci"),
    await createTag(db.client, "Szybkie"),
  ];
  const cake = await createRecipe(
    db.client,
    {
      ...content({
        name: "Żółty sernik „babci” <Zosi>",
        personalNotes: "Dla Kasi: mniej cukru.\nWięcej rodzynek & skórki.",
        ingredientGroups: [
          { name: "Spód", ingredients: ["200 g mąki", "100 g masła"] },
          { name: "Masa", ingredients: ["1 kg sera", "5 jajek", "100 g masła"] },
        ],
        steps: ["Zagnieść spód.", "Utrzeć masę.", "Piec 60 minut."],
        tips: ["Studzić w piekarniku.", "Nie otwierać drzwiczek."],
        categoryIds: [cakes.id, soups.id],
        tagIds: [quick.id, granny.id],
      }),
      photos: {
        dishPhotoId: photo.dish.id,
        originalPhotoIds: [photo.page2.id, photo.page1.id, photo.shared.id],
      },
    },
    "PUBLISHED",
  );
  await setFavourite(db.client, cake.id, true);
  const soup = await createRecipe(
    db.client,
    {
      ...content({ name: "Żurek", categoryIds: [soups.id] }),
      photos: { dishPhotoId: null, originalPhotoIds: [photo.shared.id] },
    },
    "PUBLISHED",
  );
  const trashed = await createRecipe(
    db.client,
    {
      ...content({ name: "Wyrzucony", tagIds: [granny.id] }),
      photos: { dishPhotoId: photo.dish.id, originalPhotoIds: [] },
    },
    "PUBLISHED",
  );
  await moveRecipeToTrash(db.client, trashed.id);
  // Dates that are not today, so that a restoration with its own would be noticed.
  for (const [index, { id }] of [cake, soup, trashed].entries()) {
    await db.client.recipe.update({
      where: { id },
      data: {
        createdAt: new Date(Date.UTC(2020, index, 1)),
        updatedAt: new Date(Date.UTC(2021, index, 1, 12, 30)),
      },
    });
  }
  return { uploaded, photo, cake, soup, trashed, unused };
}

describe("a backup", () => {
  it("contains everything, readable for people and for programs", async () => {
    const { uploaded } = await fill(source);
    const summary = backupEndpoint.response.parse((await source.get("/backup")).json());
    expect(summary).toMatchObject({
      recipes: 3,
      trashedRecipes: 1,
      photographs: 4,
      missingPhotographs: 0,
    });
    const files = await unpack(await source.backup());
    const names = [...files.keys()].toSorted();
    expect(names).toEqual(
      [
        PATHS.readme,
        PATHS.index,
        PATHS.labels,
        PATHS.manifest,
        "przepisy/zolty-sernik-babci-zosi.html",
        "przepisy/zurek.html",
        "kosz/wyrzucony.html",
        "dane/przepisy/zolty-sernik-babci-zosi.json",
        "dane/przepisy/zurek.json",
        "dane/przepisy/wyrzucony.json",
        ...names.filter((name) => name.startsWith("zdjecia/")),
      ].toSorted(),
    );
    // Four uploaded files exactly as they were, and a smaller copy of each.
    const originals = names.filter((name) => PHOTO_FILE.test(name));
    expect(originals.map((name) => sha256(files.get(name)!)).toSorted()).toEqual(
      Object.values(uploaded).map(sha256).toSorted(),
    );
    expect(names.filter((name) => name.startsWith(FOLDERS.views))).toHaveLength(4);

    // The manifest describes every other file.
    const manifest = JSON.parse(files.get(PATHS.manifest)!.toString()) as {
      files: { path: string; byteSize: number; sha256: string }[];
    };
    expect(manifest).toMatchObject({
      format: "przepisy-marysi-backup",
      formatVersion: 1,
      counts: { recipes: 3, trashedRecipes: 1, photographs: 4, missingPhotographs: 0 },
    });
    expect(manifest.files.map(({ path }) => path).toSorted()).toEqual(
      names.filter((name) => name !== PATHS.manifest),
    );
    for (const { path, byteSize, sha256: expected } of manifest.files) {
      const data = files.get(path)!;
      expect([path, data.length, sha256(data)]).toEqual([path, byteSize, expected]);
    }

    const page = files.get("przepisy/zolty-sernik-babci-zosi.html")!.toString();
    for (const text of ["Spód", "5 jajek", "Studzić", "Ulubiony", "Od babci"]) {
      expect(page).toContain(text);
    }
    expect(page).toContain("&lt;Zosi&gt;");
    expect(page).not.toContain("<Zosi>");
    for (const [, link] of page.matchAll(/(?:src|href)="\.\.\/([^"]+)"/g)) {
      expect(names).toContain(link);
    }
    expect(files.get("kosz/wyrzucony.html")!.toString()).toContain("był w koszu");
  });

  it("is made of an empty cookbook, too", async () => {
    const { report } = await target.examine(await source.backup());
    expect(report).toMatchObject({ recipes: 0, photographs: 0, problems: [] });
  });

  it("says which photographs the storage has lost, and saves the rest", async () => {
    const { photo } = await fill(source);
    const { storageKey } = await source.photos().get(photo.page1.id);
    await source.storage.files.remove(storageKey);
    expect((await source.get("/backup")).json()).toMatchObject({
      photographs: 3,
      missingPhotographs: 1,
    });
    const { id, report } = await target.examine(await source.backup());
    expect(report.photographs).toBe(3);
    expect(report.problems).toEqual([
      { kind: "photo-not-in-backup", recipe: "Żółty sernik „babci” <Zosi>" },
    ]);
    expect(await target.restore(id)).toMatchObject({ step: "done" });
    const { recipes } = await snapshot(target);
    expect(
      recipes.find(({ name }) => name?.includes("sernik"))?.originalPhotos,
    ).toHaveLength(2);
  });
});

describe("the round trip into an empty cookbook", () => {
  it("brings back every record, relation and file", async () => {
    const { uploaded, trashed, cake } = await fill(source);
    const before = await snapshot(source);
    const { id, report } = await target.examine(await source.backup());
    expect(report).toMatchObject({
      recipes: 3,
      trashedRecipes: 1,
      photographs: 4,
      alreadyPresent: 0,
      newRecipes: 3,
      similar: [],
      problems: [],
    });
    // Checking alone changes nothing.
    expect(await snapshot(target)).toEqual({ recipes: [], categories: [], tags: [] });
    expect(await target.storage.list()).toEqual([]);

    const state = await target.restore(id);
    expect(state).toMatchObject({
      step: "done",
      result: { recipes: 3, trashedRecipes: 1, skipped: 0, photographs: 4 },
    });
    expect(target.errors).toEqual([]);

    expect(await snapshot(target)).toEqual(before);

    // The files in the storage are those that were uploaded once, byte for byte.
    const media = await target.db.client.mediaAsset.findMany();
    expect(media).toHaveLength(4);
    expect(media.every(({ expiresAt }) => expiresAt === null)).toBe(true);
    const stored = await Promise.all(
      media.map(async ({ storageKey }) =>
        sha256(await target.storage.files.read(storageKey)),
      ),
    );
    expect(stored.toSorted()).toEqual(Object.values(uploaded).map(sha256).toSorted());

    // Later clean-ups leave all of it, and the trash has its 30 days again.
    const maintainIn = (days: number) =>
      maintain({
        client: target.db.client,
        photos: target.photos(),
        log: {
          info: () => undefined,
          error: (error: unknown) => void target.errors.push(error),
        },
        now: new Date(Date.now() + days * 86_400_000),
      });
    await maintainIn(29);
    expect(await snapshot(target)).toEqual(before);
    await maintainIn(31);
    await maintainIn(100);
    const left = await snapshot(target);
    expect(left.recipes).toEqual(before.recipes.filter((r) => r.id !== trashed.id));
    expect(await target.db.client.mediaAsset.count()).toBe(4);
    expect(target.errors).toEqual([]);

    // Devices see versions that they cannot have.
    const restored = await getRecipe(target.db.client, cake.id);
    expect(restored.version).toBeGreaterThan(1000);
  });

  it("can be repeated without doubling anything", async () => {
    await fill(source);
    const archive = await source.backup();
    const first = await target.examine(archive);
    await target.restore(first.id);
    const before = await snapshot(target);
    const { id, report } = await target.examine(archive);
    expect(report).toMatchObject({ alreadyPresent: 3, newRecipes: 0, similar: [] });
    expect(await target.restore(id, "add")).toMatchObject({
      step: "done",
      result: { recipes: 0, skipped: 3 },
    });
    expect(await snapshot(target)).toEqual(before);
    // A backup of the restored cookbook is as good as the first.
    const again = await source.examine(await target.backup());
    expect(again.report).toMatchObject({ alreadyPresent: 3, problems: [] });
  });

  it("accepts an archive that was unpacked and packed again by a computer", async () => {
    await fill(source);
    const files = await unpack(await source.backup());
    const packed: Files = new Map([["kopia/.DS_Store", Buffer.from("x")]]);
    for (const [path, data] of files) packed.set(`kopia/${path}`, data);
    packed.set("__MACOSX/kopia/._zurek", Buffer.from("x"));
    const { report } = await target.examine(await pack(packed, { compress: true }));
    expect(report).toMatchObject({ recipes: 3, photographs: 4, problems: [] });
  });
});

describe("recipes that the cookbook has", () => {
  it("are never overwritten", async () => {
    const { soup, trashed } = await fill(source);
    const archive = await source.backup();
    const { id: first } = await target.examine(archive);
    await target.restore(first);
    // Since then, the user has changed one and emptied the trash.
    const { version } = await getRecipe(target.db.client, soup.id);
    await updateRecipe(
      target.db.client,
      soup.id,
      version,
      content({ name: "Żurek", personalNotes: "Nowa notatka" }),
    );
    await target.send("DELETE", `/trash/${trashed.id}`);
    const present = await snapshot(target);

    const skipped = await target.examine(archive);
    expect(skipped.report).toMatchObject({
      alreadyPresent: 1,
      newRecipes: 1,
      similar: ["Żurek"],
    });
    expect(await target.restore(skipped.id)).toMatchObject({
      result: { recipes: 1, trashedRecipes: 1, skipped: 2 },
    });
    const after = await snapshot(target);
    expect(after.recipes.filter((r) => r.id !== trashed.id)).toEqual(present.recipes);

    const added = await target.examine(archive);
    expect(await target.restore(added.id, "add")).toMatchObject({
      result: { recipes: 1 },
    });
    const { recipes } = await snapshot(target);
    const soups = recipes.filter(({ name }) => name?.startsWith("Żurek"));
    expect(soups.map(({ name }) => name).toSorted()).toEqual([
      "Żurek",
      "Żurek (z kopii)",
    ]);
    expect(soups.find(({ id }) => id === soup.id)?.personalNotes).toBe("Nowa notatka");
  });

  it("come back beside the one in the trash", async () => {
    const { soup } = await fill(source);
    const archive = await source.backup();
    await source.send("DELETE", `/recipes/${soup.id}`);
    const { id, report } = await source.examine(archive);
    expect(report).toMatchObject({ alreadyPresent: 2, newRecipes: 1 });
    await source.restore(id);
    const soups = (await snapshot(source)).recipes.filter(({ name }) => name === "Żurek");
    expect(soups.map(({ isInTrash }) => isInTrash).toSorted()).toEqual([false, true]);
  });

  it("get back photographs that the storage has lost", async () => {
    const { photo, uploaded } = await fill(source);
    const archive = await source.backup();
    const media = await source.photos().get(photo.page2.id);
    await source.storage.files.remove(media.storageKey);
    await source.storage.files.remove(media.variants[0]!.storageKey);
    const { id, report } = await source.examine(archive);
    expect(report).toMatchObject({ alreadyPresent: 3, photographsToRepair: 1 });
    expect(await source.restore(id)).toMatchObject({
      result: { recipes: 0, repairedPhotographs: 1 },
    });
    const { originalUrl } = await source
      .photos()
      .get(photo.page2.id)
      .then(() => photo.page2);
    const response = await source.get(originalUrl);
    expect(sha256(response.rawPayload)).toBe(sha256(uploaded.page2));
    expect((await source.get("/backup")).json()).toMatchObject({ missingPhotographs: 0 });
  });
});

describe("a restoration that fails", () => {
  it("leaves nothing visible when the storage breaks, and can be repeated", async () => {
    await fill(source);
    const { id } = await target.examine(await source.backup());
    let left = 3;
    target.files.put = (key, data) =>
      left-- > 0
        ? target.storage.files.put(key, data)
        : Promise.reject(new Error("The storage is away"));
    expect(await target.restore(id)).toMatchObject({ step: "failed" });
    expect(await snapshot(target)).toEqual({ recipes: [], categories: [], tags: [] });
    expect((await target.get("/recipes")).json()).toMatchObject({ total: 0 });

    Object.assign(target.files, target.storage.files);
    expect(await target.restore(id)).toMatchObject({ step: "done" });
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });

  it("leaves nothing when the database breaks at the very end", async () => {
    await fill(source);
    const { id } = await target.examine(await source.backup());
    const { client } = target.db;
    await client.$executeRawUnsafe(`
      CREATE FUNCTION break() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'broken'; END $$`);
    await client.$executeRawUnsafe(`
      CREATE TRIGGER break BEFORE INSERT ON recipe_media
      FOR EACH ROW EXECUTE FUNCTION break()`);
    try {
      expect(await target.restore(id)).toMatchObject({ step: "failed" });
    } finally {
      await client.$executeRawUnsafe("DROP FUNCTION break() CASCADE");
    }
    expect(await snapshot(target)).toEqual({ recipes: [], categories: [], tags: [] });
    // The photographs that had arrived are forgotten like all others without a recipe.
    const waiting = await client.mediaAsset.findMany();
    expect(waiting).toHaveLength(4);
    expect(waiting.every(({ expiresAt }) => expiresAt !== null)).toBe(true);

    expect(await target.restore(id)).toMatchObject({ step: "done" });
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });
});

describe("a file that cannot be trusted", () => {
  let files: Files;
  let archive: Buffer;
  beforeEach(async () => {
    await fill(source);
    archive = await source.backup();
    files = await unpack(archive);
  });
  const refusal = async (file: Buffer) => {
    const { state } = await target.check(file);
    expect(await target.db.client.recipe.count()).toBe(0);
    return state.step === "refused" ? state.reason : state;
  };

  it("is refused when it is something else or cut off", async () => {
    expect(await refusal(await picture())).toBe("not-a-backup");
    expect(await refusal(await pack(new Map([["a.txt", Buffer.from("a")]])))).toBe(
      "not-a-backup",
    );
    expect(await refusal(archive.subarray(0, archive.length / 2))).toBe("damaged");
  });

  it("is refused with an invalid or newer manifest", async () => {
    const broken = new Map([...files, [PATHS.manifest, Buffer.from("{")]]);
    expect(await refusal(await pack(broken))).toBe("invalid-manifest");
    const newer = editManifest(files, (manifest) => (manifest["formatVersion"] = 2));
    expect(await refusal(await pack(newer))).toBe("newer-version");
    const wrong = editManifest(files, ({ counts }) => (counts["recipes"] = 7));
    expect(await refusal(await pack(wrong))).toBe("invalid-manifest");
  });

  it("is refused with files that do not belong there", async () => {
    const script = new Map([...files, ["przepisy/program.exe", Buffer.from("MZ")]]);
    expect(await refusal(await pack(script))).toBe("unexpected-file");
    const unlisted = new Map([...files, ["przepisy/obcy.html", Buffer.from("x")]]);
    expect(await refusal(await pack(unlisted))).toBe("unexpected-file");
  });

  it("reports what is damaged and brings back the rest", async () => {
    const [cakePath] = dataOf(files, "Żółty sernik „babci” <Zosi>");
    const [, soup] = dataOf(files, "Żurek");
    const damaged = new Map(files);
    damaged.set(
      cakePath,
      Buffer.from(files.get(cakePath)!.toString().replace("1 kg", "9 kg")),
    );
    damaged.delete(soup.originalPhotos[0]!.file!);
    const { id, report } = await target.examine(await pack(damaged));
    expect(report).toMatchObject({ recipes: 2, photographs: 1 });
    expect(report.problems).toEqual([
      { kind: "recipe-damaged", recipe: "Żółty sernik „babci” <Zosi>" },
      { kind: "photo-missing", recipe: "Żurek" },
    ]);
    expect(await target.restore(id)).toMatchObject({ result: { recipes: 2 } });
  });

  it("never brings back a photograph that is something else", async () => {
    const [path, soup] = dataOf(files, "Żurek");
    const page = Buffer.from("<script>alert(1)</script>");
    const photo = {
      ...soup.originalPhotos[0]!,
      sha256: sha256(page),
      byteSize: page.length,
    };
    const forged = forge(files, {
      [photo.file!]: page,
      [path]: json({ ...soup, originalPhotos: [photo] }),
    });
    const { report } = await target.examine(await pack(forged));
    expect(report.problems).toContainEqual({ kind: "photo-damaged", recipe: "Żurek" });
  });

  it("keeps text from the file as text", async () => {
    const [path, soup] = dataOf(files, "Żurek");
    const name = `<img src=x onerror="alert(1)">`;
    const { id } = await target.examine(
      await pack(forge(files, { [path]: json({ ...soup, name }) })),
    );
    await target.restore(id);
    expect((await getRecipe(target.db.client, soup.id)).name).toBe(name);
    const again = await unpack(await target.backup());
    for (const [file, data] of again) {
      if (file.endsWith(".html")) expect(data.toString()).not.toContain("<img src=x");
    }
  });

  it("brings back a recipe without preparation steps", async () => {
    const [path, soup] = dataOf(files, "Żurek");
    const forged = forge(files, { [path]: json({ ...soup, steps: [] }) });
    const { id, report } = await target.examine(await pack(forged));
    expect(report.problems).toEqual([]);
    await target.restore(id);
    expect(await getRecipe(target.db.client, soup.id)).toMatchObject({
      status: "PUBLISHED",
      steps: [],
    });
  });

  it("refuses recipes that the cookbook could not contain", async () => {
    const [path, soup] = dataOf(files, "Żurek");
    for (const change of [
      { ingredientGroups: [] },
      { name: "x".repeat(5000) },
      { id: "../../etc" },
      { personalNotes: "a\0b" },
    ]) {
      const forged = forge(files, { [path]: json({ ...soup, ...change }) });
      const { report } = await target.examine(await pack(forged));
      expect(report.problems.map(({ kind }) => kind)).toEqual(["recipe-damaged"]);
      expect(report.recipes).toBe(2);
    }
  });
});

describe("the upload", () => {
  it("takes parts twice, and refuses gaps, other files and too much", async () => {
    await fill(source);
    const archive = await source.backup();
    const begin = async (byteSize: number) =>
      target.send("POST", "/restoration", { byteSize });
    expect((await begin(51 * 1024 * 1024)).json()).toMatchObject({
      error: { code: "BACKUP_TOO_LARGE" },
    });
    const { id } = restorationSchema.parse((await begin(archive.length)).json());
    const [first, rest] = [archive.subarray(0, 1000), archive.subarray(1000)];
    await target.sendPart(id, 0, first);
    expect((await target.sendPart(id, 0, first)).json()).toMatchObject({
      state: { step: "uploading", received: 1000 },
    });
    expect((await target.sendPart(id, 5000, first)).json()).toMatchObject({
      error: { code: "RESTORATION_LOST" },
    });
    expect(
      (await target.send("POST", `/restoration/${id}/start`, { similar: "skip" })).json(),
    ).toMatchObject({ error: { code: "RESTORATION_LOST" } });
    expect((await target.sendPart(id, 1000, rest)).statusCode).toBe(200);
    expect((await target.sendPart(id, 1000, rest)).statusCode).toBe(200);

    // Another file takes its place, and the first one is gone.
    const next = restorationSchema.parse((await begin(10)).json());
    expect((await target.sendPart(id, 0, first)).statusCode).toBeGreaterThanOrEqual(400);
    expect((await target.send("DELETE", `/restoration/${next.id}`)).statusCode).toBe(200);
    expect((await target.get("/restoration")).json()).toEqual({ restoration: null });
  });

  it("is closed to strangers and other sites", async () => {
    const app = target.app();
    for (const url of ["/backup", "/backup/file", "/restoration"]) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
    const payload = { byteSize: 10 };
    const request = { method: "POST", url: "/restoration", payload } as const;
    const headers = { origin: ORIGIN };
    expect((await app.inject({ ...request, headers })).statusCode).toBe(401);
  });
});
