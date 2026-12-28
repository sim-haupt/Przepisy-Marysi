import { createHash, randomUUID } from "node:crypto";
import type { MediaVariantKind, NewMediaAsset, RecipeContent } from "@przepisy/shared";
import { afterAll, beforeAll, inject } from "vitest";
import {
  announceFiles,
  createDatabase,
  type Database,
  type DatabaseClient,
  registerMedia,
} from "../../src";

declare module "vitest" {
  interface ProvidedContext {
    /** A database with all migrations applied. Test files copy it and never change it. */
    templateUrl: string;
  }
}

/**
 * Gives a test file its own copy of the migrated database. Call it once per file, and
 * use `db.client` inside tests.
 */
export function useTestDatabase() {
  const template = new URL(inject("templateUrl"));
  const templateName = template.pathname.slice(1);
  const name = `${templateName}_${randomUUID().slice(0, 8)}`;
  const url = new URL(template);
  url.pathname = `/${name}`;

  // A template can be copied only while nobody is connected to it, so administrative
  // commands go through the "postgres" database.
  const serverUrl = new URL(template);
  serverUrl.pathname = "/postgres";
  const onServer = async (sql: string) => {
    const server = createDatabase({ url: serverUrl.href });
    try {
      await server.client.$executeRawUnsafe(sql);
    } finally {
      await server.disconnect();
    }
  };

  let database: Database;
  beforeAll(async () => {
    await onServer(`CREATE DATABASE ${name} TEMPLATE ${templateName}`);
    database = createDatabase({ url: url.href });
  });
  afterAll(async () => {
    await database?.disconnect();
    await onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  });

  return {
    url: url.href,
    get client() {
      return database.client;
    },
  };
}

/** A complete recipe for tests. */
export function content(changes: Partial<RecipeContent> = {}): RecipeContent {
  return {
    name: "Placek testowy",
    personalNotes: null,
    ingredientGroups: [{ name: null, ingredients: ["300 g mąki pszennej"] }],
    steps: ["Wymieszać."],
    tips: [],
    categoryIds: [],
    tagIds: [],
    ...changes,
  };
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Metadata of an image that exists only in the test. */
export function image(changes: Partial<NewMediaAsset> = {}): NewMediaAsset {
  const key = randomUUID();
  return {
    role: "ORIGINAL",
    origin: "UPLOADED",
    storageKey: `test/${key}.jpg`,
    sha256: sha256(key),
    mimeType: "image/jpeg",
    byteSize: 1000,
    width: 40,
    height: 30,
    expiresAt: null,
    ...changes,
  };
}

export const variants = (...kinds: MediaVariantKind[]) =>
  kinds.map((kind) => ({
    kind,
    storageKey: `test/${randomUUID()}.webp`,
    mimeType: "image/webp",
    byteSize: 10,
    width: 4,
    height: 3,
  }));

/** Announces and records an image, as the upload does. */
export async function saveImage(
  db: DatabaseClient,
  changes: Partial<NewMediaAsset> = {},
  kinds: MediaVariantKind[] = [],
) {
  const media = { ...image(changes), variants: variants(...kinds) };
  const keys = [media, ...media.variants].map((file) => file.storageKey);
  await announceFiles(db, keys, new Date("2100-01-01"));
  return registerMedia(db, media);
}
