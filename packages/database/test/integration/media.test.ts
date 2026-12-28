import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addOriginalPhotos,
  createRecipe,
  deleteMedia,
  getRecipe,
  listExpiredMedia,
  MediaInUseError,
  moveRecipeToTrash,
  purgeTrash,
  RecordNotFoundError,
  registerMedia,
  removeOriginalPhoto,
  setDishPhoto,
  updateRecipe,
} from "../../src";
import { content, image, useTestDatabase } from "./fixtures";

const db = useTestDatabase();
const PAST = new Date("2026-01-01");
const LATER = new Date("2026-01-02");

const newImage = async (changes?: Parameters<typeof image>[0]) =>
  (await registerMedia(db.client, image(changes))).asset;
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
    const [dish, original] = [await newImage(), await newImage()];
    await setDishPhoto(db.client, id, dish.id);
    const { version } = await addOriginalPhotos(db.client, id, [original.id]);
    const updated = await updateRecipe(db.client, id, version, content({ name: "Nowa" }));
    expect(updated.dishPhoto?.id).toBe(dish.id);
    expect(updated.originalPhotos.map((photo) => photo.id)).toEqual([original.id]);
  });

  it("has one dish photograph, and keeps the image it replaces", async () => {
    const id = await newRecipe();
    const uploaded = await newImage();
    const generated = await newImage({ origin: "GENERATED" });
    await setDishPhoto(db.client, id, uploaded.id);
    const replaced = await setDishPhoto(db.client, id, generated.id);
    expect(replaced.dishPhoto).toMatchObject({ id: generated.id, origin: "GENERATED" });
    expect(await db.client.mediaAsset.count({ where: { id: uploaded.id } })).toBe(1);
    expect((await setDishPhoto(db.client, id, null)).dishPhoto).toBeNull();
  });

  it("changes nothing when the image does not exist", async () => {
    const id = await newRecipe();
    const dish = await newImage();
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
      data: { media: { create: { assetId: page.id, position: 0 } } },
    });
    await expect(deleteMedia(db.client, page.id)).rejects.toThrow(MediaInUseError);
    await db.client.importJob.delete({ where: { id: job.id } });
    await deleteMedia(db.client, page.id);
  });

  it("deletes variants with the image and returns all storage keys", async () => {
    const asset = await newImage();
    await db.client.mediaVariant.create({
      data: {
        assetId: asset.id,
        kind: "THUMBNAIL",
        storageKey: "test/small.webp",
        mimeType: "image/webp",
        byteSize: 10,
        width: 4,
        height: 3,
      },
    });
    expect(await deleteMedia(db.client, asset.id)).toEqual([
      asset.storageKey,
      "test/small.webp",
    ]);
    expect(await db.client.mediaVariant.count({ where: { assetId: asset.id } })).toBe(0);
  });
});

describe("fingerprints", () => {
  it("records the same file once", async () => {
    const first = image();
    const { asset } = await registerMedia(db.client, first);
    const again = await registerMedia(db.client, image({ sha256: first.sha256 }));
    expect(again).toEqual({ asset, created: false });
  });

  it("refuses a storage key that belongs to another file", async () => {
    const { storageKey } = await newImage();
    await expect(registerMedia(db.client, image({ storageKey }))).rejects.toThrow(
      "storage key",
    );
  });
});

describe("temporary images", () => {
  it("lists only expired images that nothing uses", async () => {
    const expired = await newImage({ expiresAt: PAST });
    const permanent = await newImage();
    const notYet = await newImage({ expiresAt: new Date("2100-01-01") });
    const imported = await newImage({ expiresAt: PAST });
    await db.client.importJob.create({
      data: { media: { create: { assetId: imported.id, position: 0 } } },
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
    const temporary = image({ expiresAt: PAST });
    await registerMedia(db.client, temporary);
    const again = async (expiresAt: Date | null) =>
      (await registerMedia(db.client, image({ sha256: temporary.sha256, expiresAt })))
        .asset.expiresAt;
    expect(await again(LATER)).toEqual(LATER);
    expect(await again(PAST)).toEqual(LATER);
    expect(await again(null)).toBeNull();
    expect(await again(LATER)).toBeNull();
  });
});
