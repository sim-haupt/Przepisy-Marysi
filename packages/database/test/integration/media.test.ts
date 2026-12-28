import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addOriginalPhotos,
  announceFiles,
  createRecipe,
  deleteExpiredMedia,
  deleteLooseFiles,
  deleteMedia,
  findMediaByFingerprint,
  findRecipes,
  getMedia,
  getRecipe,
  listExpiredMedia,
  MediaInUseError,
  moveRecipeToTrash,
  purgeTrash,
  RecordNotFoundError,
  type RecipePhotos,
  publishNewRecipe,
  registerMedia,
  removeOriginalPhoto,
  renewMedia,
  rotateMedia,
  scheduleUnusedMedia,
  setDishPhoto,
  updateRecipe,
} from "../../src";
import { content, image, saveImage, sha256, useTestDatabase, variants } from "./fixtures";

const db = useTestDatabase();
const PAST = new Date("2026-01-01");
const LATER = new Date("2026-01-02");

const newImage = async (changes?: Parameters<typeof image>[0]) =>
  (await saveImage(db.client, changes)).asset;
const looseFiles = async () =>
  (await db.client.looseFile.findMany()).map((file) => file.storageKey);
const newRecipe = async () => (await createRecipe(db.client, content(), "PUBLISHED")).id;

describe("photographs of a recipe", () => {
  it("keeps original photographs in the order they were added", async () => {
    const id = await newRecipe();
    const [a, b, c] = [await newImage(), await newImage(), await newImage()];
    await addOriginalPhotos(db.client, id, [b.id, a.id]);
    await addOriginalPhotos(db.client, id, [a.id, c.id]);
    const ids = async () =>
      (await getRecipe(db.client, id)).originalPhotos.map((photo) => photo.id);
    expect(await ids()).toEqual([b.id, a.id, c.id]);

    await removeOriginalPhoto(db.client, id, a.id);
    await addOriginalPhotos(db.client, id, [a.id]);
    expect(await ids()).toEqual([b.id, c.id, a.id]);
  });

  it("keeps photographs when the text is edited", async () => {
    const id = await newRecipe();
    const [dish, original] = [await newImage({ role: "DISH" }), await newImage()];
    await setDishPhoto(db.client, id, dish.id);
    const { version } = await addOriginalPhotos(db.client, id, [original.id]);
    const updated = await updateRecipe(db.client, id, version, content({ name: "Nowa" }));
    expect(updated.dishPhoto?.id).toBe(dish.id);
    expect(updated.originalPhotos.map((photo) => photo.id)).toEqual([original.id]);
  });

  it("has one dish photograph, and keeps the image it replaces", async () => {
    const id = await newRecipe();
    const uploaded = await newImage({ role: "DISH" });
    const generated = await newImage({ role: "DISH", origin: "GENERATED" });
    await setDishPhoto(db.client, id, uploaded.id);
    const replaced = await setDishPhoto(db.client, id, generated.id);
    expect(replaced.dishPhoto).toMatchObject({ id: generated.id, origin: "GENERATED" });
    expect(await db.client.mediaAsset.count({ where: { id: uploaded.id } })).toBe(1);
    expect((await setDishPhoto(db.client, id, null)).dishPhoto).toBeNull();
  });

  it("changes nothing when the image does not exist", async () => {
    const id = await newRecipe();
    const dish = await newImage({ role: "DISH" });
    await setDishPhoto(db.client, id, dish.id);
    await expect(setDishPhoto(db.client, id, randomUUID())).rejects.toThrow(
      RecordNotFoundError,
    );
    expect((await getRecipe(db.client, id)).dishPhoto?.id).toBe(dish.id);
  });
});

describe("shared images", () => {
  it("cannot be deleted while any recipe uses them", async () => {
    const [first, second] = [await newRecipe(), await newRecipe()];
    const page = await newImage();
    await addOriginalPhotos(db.client, first, [page.id]);
    await addOriginalPhotos(db.client, second, [page.id]);
    await expect(deleteMedia(db.client, page.id)).rejects.toThrow(MediaInUseError);

    // Purging one recipe leaves the photograph of the other.
    await moveRecipeToTrash(db.client, first);
    await purgeTrash(db.client, new Date(Date.now() + 1000));
    expect((await getRecipe(db.client, second)).originalPhotos).toHaveLength(1);
    await expect(deleteMedia(db.client, page.id)).rejects.toThrow(MediaInUseError);

    await removeOriginalPhoto(db.client, second, page.id);
    expect(await deleteMedia(db.client, page.id)).toEqual([page.storageKey]);
  });

  it("cannot be deleted while a recipe in the trash uses them", async () => {
    const id = await newRecipe();
    const page = await newImage();
    await addOriginalPhotos(db.client, id, [page.id]);
    await moveRecipeToTrash(db.client, id);
    await expect(deleteMedia(db.client, page.id)).rejects.toThrow(MediaInUseError);
  });

  it("cannot be deleted while an import uses them", async () => {
    const page = await newImage({ expiresAt: PAST });
    const job = await db.client.importJob.create({
      data: {
        fingerprint: sha256("import"),
        media: { create: { assetId: page.id, position: 0 } },
      },
    });
    await expect(deleteMedia(db.client, page.id)).rejects.toThrow(MediaInUseError);
    await db.client.importJob.delete({ where: { id: job.id } });
    await deleteMedia(db.client, page.id);
  });

  it("deletes variants with the image and leaves all files to the cleanup", async () => {
    const { asset } = await saveImage(db.client, {}, ["THUMBNAIL", "DISPLAY"]);
    const keys = [asset.storageKey, ...asset.variants.map((v) => v.storageKey)];
    expect(await deleteMedia(db.client, asset.id)).toEqual(keys);
    expect(await db.client.mediaVariant.count({ where: { assetId: asset.id } })).toBe(0);
    expect(await looseFiles()).toEqual(expect.arrayContaining(keys));
  });
});

describe("fingerprints", () => {
  it("records the same file once", async () => {
    const { asset } = await saveImage(db.client, {}, ["THUMBNAIL"]);
    const { sha256, role } = asset;
    const again = await saveImage(db.client, { sha256 }, ["THUMBNAIL"]);
    expect(again).toEqual({ asset, created: false });
    expect(await findMediaByFingerprint(db.client, { sha256, role }, LATER)).toEqual(
      asset,
    );
  });

  it("keeps a dish and an original apart, even if the file is the same", async () => {
    const original = await newImage();
    const { sha256 } = original;
    const dish = await saveImage(db.client, { sha256, role: "DISH" });
    expect(dish.created).toBe(true);

    const id = await newRecipe();
    await addOriginalPhotos(db.client, id, [original.id]);
    await setDishPhoto(db.client, id, dish.asset.id);
    const { originalPhotos } = await setDishPhoto(db.client, id, null);
    expect(originalPhotos).toEqual([{ ...original, expiresAt: null }]);
    await deleteMedia(db.client, dish.asset.id);
    expect(await looseFiles()).not.toContain(original.storageKey);
    await expect(setDishPhoto(db.client, id, original.id)).rejects.toThrow(
      RecordNotFoundError,
    );
    const { id: otherDish } = await newImage({ role: "DISH" });
    await expect(addOriginalPhotos(db.client, id, [otherDish])).rejects.toThrow(
      RecordNotFoundError,
    );
  });

  it("refuses a storage key that belongs to another file", async () => {
    const { storageKey } = await newImage();
    await expect(
      registerMedia(db.client, { ...image({ storageKey }), variants: [] }),
    ).rejects.toThrow("storage key");
  });
});

describe("temporary images", () => {
  it("lists only expired images that nothing uses", async () => {
    const expired = await newImage({ expiresAt: PAST });
    const permanent = await newImage();
    const notYet = await newImage({ expiresAt: new Date("2100-01-01") });
    const imported = await newImage({ expiresAt: PAST });
    await db.client.importJob.create({
      data: {
        fingerprint: sha256("import"),
        media: { create: { assetId: imported.id, position: 0 } },
      },
    });
    const ids = (await listExpiredMedia(db.client, LATER)).map((asset) => asset.id);
    expect(ids).toContain(expired.id);
    for (const { id } of [permanent, notYet, imported]) expect(ids).not.toContain(id);
  });

  it("become permanent when a recipe uses them, also after they leave it", async () => {
    const id = await newRecipe();
    const page = await newImage({ expiresAt: PAST });
    await addOriginalPhotos(db.client, id, [page.id]);
    await removeOriginalPhoto(db.client, id, page.id);
    const { expiresAt } = await db.client.mediaAsset.findUniqueOrThrow({
      where: { id: page.id },
    });
    expect(expiresAt).toBeNull();
  });

  it("live as long as their longest use needs", async () => {
    const { sha256 } = await newImage({ expiresAt: PAST });
    const again = async (expiresAt: Date | null) =>
      (await saveImage(db.client, { sha256, expiresAt })).asset.expiresAt;
    expect(await again(LATER)).toEqual(LATER);
    expect(await again(PAST)).toEqual(LATER);
    expect(await again(null)).toBeNull();
    expect(await again(LATER)).toBeNull();
  });
});

describe("photographs saved with the text", () => {
  const save = (id: string, version: number, photos: RecipePhotos) =>
    updateRecipe(db.client, id, version, { ...content(), photos });

  it("replace what the recipe had, in the order of the list", async () => {
    const id = await newRecipe();
    const [a, b, c] = [await newImage(), await newImage(), await newImage()];
    const dish = await newImage({ role: "DISH" });
    const first = await save(id, 1, {
      dishPhotoId: dish.id,
      originalPhotoIds: [a.id, b.id, c.id],
    });
    expect(first.dishPhoto?.id).toBe(dish.id);
    const second = await save(id, first.version, {
      dishPhotoId: null,
      originalPhotoIds: [c.id, a.id],
    });
    expect(second.dishPhoto).toBeNull();
    expect(second.originalPhotos.map((photo) => photo.id)).toEqual([c.id, a.id]);
  });

  it("belong to a new recipe that is sent twice", async () => {
    const id = randomUUID();
    const [page, dish] = [await newImage(), await newImage({ role: "DISH" })];
    const photos = { dishPhotoId: dish.id, originalPhotoIds: [page.id] };
    const send = (photos: RecipePhotos) =>
      publishNewRecipe(db.client, id, { ...content({ name: "Zurek" }), photos });
    const saved = await send(photos);
    expect(saved.version).toBe(1);
    expect(await send(photos)).toEqual(saved);
    expect((await send({ ...photos, dishPhotoId: null })).dishPhoto).toBeNull();

    await setDishPhoto(db.client, id, dish.id);
    const { recipes } = await findRecipes(db.client, { search: "zurek", limit: 1 });
    expect(recipes[0]!.dishPhoto?.id).toBe(dish.id);
  });

  it("save nothing when one of them is gone", async () => {
    const id = await newRecipe();
    const photos = { dishPhotoId: null, originalPhotoIds: [randomUUID()] };
    await expect(save(id, 1, photos)).rejects.toThrow(RecordNotFoundError);
    expect((await getRecipe(db.client, id)).version).toBe(1);
  });
});

describe("turning", () => {
  it("replaces the variants, keeps the original and changes every recipe", async () => {
    const { asset } = await saveImage(db.client, {}, ["THUMBNAIL", "DISPLAY"]);
    const [first, second] = [await newRecipe(), await newRecipe()];
    for (const id of [first, second]) await addOriginalPhotos(db.client, id, [asset.id]);

    const turned = variants("THUMBNAIL", "DISPLAY");
    // Files that were not announced could be left behind after a crash.
    await expect(rotateMedia(db.client, asset.id, 90, turned)).rejects.toThrow(
      "not announced",
    );
    expect((await getMedia(db.client, asset.id)).rotation).toBe(0);

    await announceFiles(
      db.client,
      turned.map((file) => file.storageKey),
      LATER,
    );
    const after = await rotateMedia(db.client, asset.id, 90, turned);
    expect(after).toMatchObject({ rotation: 90, storageKey: asset.storageKey });
    expect(after.variants.map((v) => v.storageKey).sort()).toEqual(
      turned.map((v) => v.storageKey).sort(),
    );
    const loose = await looseFiles();
    for (const { storageKey } of asset.variants) expect(loose).toContain(storageKey);
    expect(loose).not.toContain(asset.storageKey);
    for (const id of [first, second]) {
      expect((await getRecipe(db.client, id)).version).toBe(3);
    }
  });
});

describe("cleanup", () => {
  const inUse = async (page: { id: string }) => {
    const id = await newRecipe();
    await addOriginalPhotos(db.client, id, [page.id]);
    return id;
  };

  it("gives unused images a last day, and deletes them after it", async () => {
    const [shared, single] = [await newImage(), await newImage()];
    const [first, second] = [await inUse(shared), await inUse(shared)];
    await addOriginalPhotos(db.client, first, [single.id]);
    await moveRecipeToTrash(db.client, first);
    await scheduleUnusedMedia(db.client, LATER);
    expect((await getMedia(db.client, single.id)).expiresAt).toBeNull();

    await purgeTrash(db.client, new Date(Date.now() + 1000));
    await scheduleUnusedMedia(db.client, LATER);
    expect((await getMedia(db.client, single.id)).expiresAt).toEqual(LATER);
    await deleteExpiredMedia(db.client, PAST);
    await getMedia(db.client, single.id);
    await deleteExpiredMedia(db.client, LATER);
    await expect(getMedia(db.client, single.id)).rejects.toThrow(RecordNotFoundError);
    expect(await looseFiles()).toContain(single.storageKey);
    // The other recipe still shows it.
    expect((await getRecipe(db.client, second)).originalPhotos).toHaveLength(1);
  });

  it("keeps an image that a recipe has begun to use again", async () => {
    const page = await newImage({ expiresAt: PAST });
    await inUse(page);
    await expect(
      deleteMedia(db.client, page.id, { expiredBefore: LATER }),
    ).rejects.toThrow(RecordNotFoundError);
  });

  it("keeps photographs of a form that was opened again", async () => {
    const page = await newImage({ expiresAt: PAST });
    const found = await renewMedia(db.client, [page.id, randomUUID()], LATER);
    expect(found.map(({ id }) => id)).toEqual([page.id]);
    expect((await getMedia(db.client, page.id)).expiresAt).toEqual(LATER);
  });

  it("deletes announced files that never became an image, and nothing else", async () => {
    await db.client.looseFile.deleteMany();
    const kept = await newImage();
    await announceFiles(db.client, ["test/lost", "test/stuck"], PAST);
    await announceFiles(db.client, ["test/running"], LATER);
    const deleted: string[] = [];
    const errors: unknown[] = [];
    const run = (isStuck: boolean) =>
      deleteLooseFiles(
        db.client,
        PAST,
        (key) => {
          if (isStuck && key === "test/stuck") return Promise.reject(new Error("down"));
          deleted.push(key);
          return Promise.resolve();
        },
        (error) => errors.push(error),
      );
    expect(await run(true)).toBe(1);
    expect(deleted).toEqual(["test/lost"]);
    expect(errors).toHaveLength(1);
    expect((await looseFiles()).sort()).toEqual(["test/running", "test/stuck"]);

    expect(await run(false)).toBe(1);
    expect(deleted).toEqual(["test/lost", "test/stuck"]);
    expect(deleted).not.toContain(kept.storageKey);
  });

  it("does not let an image use files that the cleanup has taken", async () => {
    const media = { ...image(), variants: variants("THUMBNAIL") };
    await announceFiles(db.client, [media.storageKey], LATER);
    await expect(registerMedia(db.client, media)).rejects.toThrow("not announced");
    const { sha256, role } = media;
    expect(await findMediaByFingerprint(db.client, { sha256, role }, LATER)).toBeNull();
  });
});
