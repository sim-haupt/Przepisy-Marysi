import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRecipe, inTransaction, publishRecipe } from "../../src";
import { content, image, saveImage, sha256, useTestDatabase } from "./fixtures";

/*
 * These tests go around the access layer on purpose. They prove that the database itself
 * refuses wrong data, whatever code writes it.
 */

const db = useTestDatabase();
const now = new Date();
const later = new Date(now.getTime() + 60_000);

const draft = async () => (await createRecipe(db.client, content())).id;
const published = async (changes?: Parameters<typeof content>[0]) =>
  createRecipe(db.client, content(changes), "PUBLISHED");

describe("published recipes", () => {
  it("cannot be created or published without their parts", async () => {
    const recipe = (status: "PUBLISHED" | "DRAFT", name: string | null) =>
      db.client.recipe.create({ data: { status, name } });
    await expect(recipe("PUBLISHED", null)).rejects.toThrow("recipe_published_has_name");
    await expect(recipe("PUBLISHED", "Pusty")).rejects.toThrow("has no ingredient");
    const { id } = await recipe("DRAFT", "Pusty");
    await expect(
      db.client.recipe.update({ where: { id }, data: { status: "PUBLISHED" } }),
    ).rejects.toThrow("has no ingredient");
  });

  it("cannot lose their last ingredient or group", async () => {
    const { ingredientGroups } = await published();
    const groupId = ingredientGroups[0]!.id;
    await expect(db.client.ingredient.deleteMany({ where: { groupId } })).rejects.toThrow(
      "has no ingredient",
    );
    await expect(
      db.client.ingredientGroup.delete({ where: { id: groupId } }),
    ).rejects.toThrow("has no ingredient");
    expect(await db.client.ingredient.count({ where: { groupId } })).toBe(1);
  });

  it("may lose all their steps", async () => {
    const { id } = await published();
    await db.client.preparationStep.deleteMany({ where: { recipeId: id } });
    expect(await db.client.preparationStep.count({ where: { recipeId: id } })).toBe(0);
  });

  it("cannot lose their last two ingredients to two simultaneous transactions", async () => {
    const { ingredientGroups } = await published({
      ingredientGroups: [{ name: null, ingredients: ["a", "b"] }],
    });
    let bothDeleted = () => {};
    const waitForBoth = new Promise<void>((resolve) => (bothDeleted = resolve));
    let ready = 0;
    const results = await Promise.allSettled(
      ingredientGroups[0]!.ingredients.map(({ id }) =>
        inTransaction(db.client, async (tx) => {
          await tx.ingredient.delete({ where: { id } });
          // Commit only after the other transaction has deleted its ingredient too.
          if (++ready === 2) bothDeleted();
          await waitForBoth;
        }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("may be incomplete in the middle of a transaction", async () => {
    const { ingredientGroups } = await published();
    const groupId = ingredientGroups[0]!.id;
    await inTransaction(db.client, async (tx) => {
      await tx.ingredient.deleteMany({ where: { groupId } });
      await tx.ingredient.create({ data: { groupId, position: 0, text: "sól" } });
    });
  });

  it("can be deleted as a whole", async () => {
    const { id } = await published();
    await db.client.recipe.delete({ where: { id } });
    expect(await db.client.ingredientGroup.count({ where: { recipeId: id } })).toBe(0);
  });

  it("reports the failure when the check runs at commit", async () => {
    const { id } = await createRecipe(db.client, content());
    await expect(
      inTransaction(db.client, async (tx) => {
        await publishRecipe(tx, id, 1);
        await tx.ingredientGroup.deleteMany({ where: { recipeId: id } });
      }),
    ).rejects.toThrow("has no ingredient");
    const { status } = await db.client.recipe.findUniqueOrThrow({ where: { id } });
    expect(status).toBe("DRAFT");
  });
});

describe("order", () => {
  it("has no duplicate or negative positions", async () => {
    const recipeId = await draft();
    const group = await db.client.ingredientGroup.findFirstOrThrow({
      where: { recipeId },
    });
    const text = "x";
    for (const position of [0, -1]) {
      const data = { recipeId, position, text };
      await expect(db.client.preparationStep.create({ data })).rejects.toThrow();
      await expect(
        db.client.ingredientGroup.create({ data: { recipeId, position } }),
      ).rejects.toThrow();
      await expect(
        db.client.ingredient.create({ data: { groupId: group.id, position, text } }),
      ).rejects.toThrow();
    }
    await db.client.recipeTip.create({ data: { recipeId, position: 0, text } });
    await expect(
      db.client.recipeTip.create({ data: { recipeId, position: 0, text } }),
    ).rejects.toThrow();
  });
});

describe("text", () => {
  it("is never blank, not even in a draft", async () => {
    const recipeId = await draft();
    const line = { recipeId, position: 9, text: " \n" };
    await expect(db.client.preparationStep.create({ data: line })).rejects.toThrow(
      "preparation_step_text_not_blank",
    );
    await expect(db.client.recipeTip.create({ data: line })).rejects.toThrow(
      "recipe_tip_text_not_blank",
    );
    await expect(db.client.recipe.create({ data: { name: " " } })).rejects.toThrow(
      "recipe_name_not_blank",
    );
    await expect(
      db.client.ingredientGroup.create({ data: { recipeId, position: 9, name: "" } }),
    ).rejects.toThrow("ingredient_group_name_not_blank");
  });
});

describe("relationships", () => {
  it("rejects children of a recipe that does not exist", async () => {
    await expect(
      db.client.preparationStep.create({
        data: { recipeId: randomUUID(), position: 0, text: "x" },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("allows one dish photograph", async () => {
    const recipeId = await draft();
    const add = async (position: number) => {
      const { asset } = await saveImage(db.client, { role: "DISH" });
      return db.client.recipeMedia.create({
        data: { recipeId, assetId: asset.id, role: "DISH", position },
      });
    };
    await add(0);
    await expect(add(0)).rejects.toMatchObject({ code: "P2002" });
    await expect(add(1)).rejects.toThrow("recipe_media_one_dish");
  });

  it("never mix photographs of dishes with originals", async () => {
    const recipeId = await draft();
    const dish = (await saveImage(db.client, { role: "DISH" })).asset;
    const original = (await saveImage(db.client)).asset;
    const link = (assetId: string, role: "DISH" | "ORIGINAL") =>
      db.client.recipeMedia.create({ data: { recipeId, assetId, role } });
    await expect(link(dish.id, "ORIGINAL")).rejects.toMatchObject({ code: "P2003" });
    await expect(link(original.id, "DISH")).rejects.toMatchObject({ code: "P2003" });
    await link(original.id, "ORIGINAL");
    await expect(
      db.client.mediaAsset.update({ where: { id: original.id }, data: { role: "DISH" } }),
    ).rejects.toThrow();
  });

  it("keeps an image generation result when its recipe is deleted", async () => {
    const recipeId = await draft();
    const { asset } = await saveImage(db.client, { origin: "GENERATED", role: "DISH" });
    const job = {
      recipeId,
      assetId: asset.id,
      model: "test",
      quality: "test",
      prompt: "test",
      promptVersion: "1",
    };
    await expect(db.client.imageGenerationJob.create({ data: job })).rejects.toThrow(
      "image_generation_job_asset_when_succeeded",
    );
    const { id } = await db.client.imageGenerationJob.create({
      data: { ...job, status: "SUCCEEDED", finishedAt: now },
    });
    await db.client.recipe.delete({ where: { id: recipeId } });
    // The job says how the image was made, so it stays as long as the image.
    expect(await db.client.imageGenerationJob.count({ where: { id } })).toBe(1);
    expect(await db.client.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
  });
});

describe("images", () => {
  it("need a valid fingerprint and an image type", async () => {
    const create = (changes: Parameters<typeof image>[0]) =>
      db.client.mediaAsset.create({ data: image(changes) });
    await expect(create({ sha256: "ABC" })).rejects.toThrow("media_asset_sha256_valid");
    await expect(create({ mimeType: "text/html" })).rejects.toThrow(
      "media_asset_file_valid",
    );
    await expect(create({ byteSize: 0 })).rejects.toThrow("media_asset_file_valid");
    await expect(
      db.client.mediaAsset.create({ data: { ...image(), rotation: 45 } }),
    ).rejects.toThrow("media_asset_rotation_valid");
  });
});

describe("imports", () => {
  const fingerprint = sha256("import");
  const running = {
    status: "RUNNING",
    claimId: randomUUID(),
    claimedUntil: later,
  } as const;

  it("keep a draft when the recipe made from it is deleted", async () => {
    const recipeId = await draft();
    const job = await db.client.importJob.create({
      data: {
        fingerprint,
        drafts: { create: { position: 0, content: { steps: ["x"] } } },
      },
      include: { drafts: true },
    });
    const { id } = job.drafts[0]!;
    await expect(
      db.client.importDraft.update({ where: { id }, data: { recipeId } }),
    ).rejects.toThrow("import_draft_recipe_when_saved");
    await expect(
      db.client.importDraft.update({
        where: { id },
        data: { recipeId, status: "SAVED" },
      }),
    ).rejects.toThrow("import_draft_saved_after_review");
    await db.client.importDraft.update({
      where: { id },
      data: { recipeId, status: "SAVED", review: { name: "x" } },
    });

    await db.client.recipe.delete({ where: { id: recipeId } });
    expect(
      await db.client.importDraft.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ recipeId: null, status: "SAVED", content: { steps: ["x"] } });

    await db.client.importJob.delete({ where: { id: job.id } });
    expect(await db.client.importDraft.count({ where: { id } })).toBe(0);
  });

  it("have an end time exactly when they have ended", async () => {
    await expect(
      db.client.importJob.create({ data: { fingerprint, status: "SUCCEEDED" } }),
    ).rejects.toThrow("import_job_finished_when_done");
    await expect(
      db.client.importJob.create({ data: { fingerprint, ...running, finishedAt: now } }),
    ).rejects.toThrow("import_job_finished_when_done");
  });

  it("belong to a process exactly while they run", async () => {
    const create = (data: object) =>
      db.client.importJob.create({ data: { fingerprint, ...data } });
    await expect(create({ status: "RUNNING" })).rejects.toThrow("claimed_while_running");
    await expect(create({ ...running, status: "RETRYABLE" })).rejects.toThrow(
      "claimed_while_running",
    );
    await create(running);
  });
});

describe("devices", () => {
  it("store only hashes of the tokens of a request for access", async () => {
    const request = {
      name: "Maria",
      deviceTokenHash: sha256("c"),
      approvalTokenHash: sha256("d"),
      expiresAt: new Date(Date.now() + 60_000),
    };
    const create = (change: object) =>
      db.client.accessRequest.create({ data: { ...request, ...change } });
    await expect(create({ deviceTokenHash: "secret" })).rejects.toThrow("hashes_valid");
    await expect(create({ approvalTokenHash: "secret" })).rejects.toThrow("hashes_valid");
    await expect(create({ name: " " })).rejects.toThrow("access_request_name_not_blank");
    await create({});
  });

  it("store only hashes of tokens, and lose their sessions when deleted", async () => {
    const { id: deviceId } = await db.client.authorizedDevice.create({
      data: { name: "Tablet testowy" },
    });
    const session = { deviceId, createdAt: now, expiresAt: later };
    await expect(
      db.client.deviceSession.create({ data: { ...session, tokenHash: "secret" } }),
    ).rejects.toThrow("device_session_token_hash_valid");
    await expect(
      db.client.deviceSession.create({
        data: { ...session, tokenHash: sha256("a"), expiresAt: now },
      }),
    ).rejects.toThrow("device_session_expires_later");
    await db.client.deviceSession.create({
      data: { ...session, tokenHash: sha256("a") },
    });

    const token = {
      tokenHash: sha256("b"),
      deviceName: "Tablet testowy",
      createdAt: now,
      expiresAt: later,
      deviceId,
    };
    await expect(db.client.setupToken.create({ data: token })).rejects.toThrow(
      "setup_token_device_when_used",
    );
    const { id } = await db.client.setupToken.create({ data: { ...token, usedAt: now } });

    await db.client.authorizedDevice.delete({ where: { id: deviceId } });
    expect(await db.client.deviceSession.count({ where: { deviceId } })).toBe(0);
    // A used code stays used.
    expect(await db.client.setupToken.findUniqueOrThrow({ where: { id } })).toMatchObject(
      { deviceId: null, usedAt: now },
    );
  });
});
