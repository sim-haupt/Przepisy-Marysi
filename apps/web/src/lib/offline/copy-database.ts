import {
  type CollectionState,
  type CopiedRecipe,
  copiedRecipeSchema,
  collectionStateEndpoint,
} from "@przepisy/shared";
import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from "idb";
import { z } from "zod";

/*
 * The copy of the collection on this device, in IndexedDB. Everything in it can be loaded from
 * the API again, so it may be emptied at any time. What exists only here, such as unfinished
 * recipes, is kept by recipe-drafts.ts.
 */

const NAME = "cookbook-copy";

/**
 * Raise it when the stores or `StoredState` change, or when a field of `CopiedRecipe` gets another
 * meaning. The copy is then emptied and loaded again. A new or missing field needs nothing:
 * records that do not fit the schema count as missing.
 */
const VERSION = 1;

const storedStateSchema = z.object({
  categories: collectionStateEndpoint.response.shape.categories,
  tags: collectionStateEndpoint.response.shape.tags,
  /** When the copy was last the same as the collection. Null until all recipes are here. */
  syncedAt: z.number().nullable(),
});

export type StoredState = z.infer<typeof storedStateSchema>;
export type Labels = Pick<CollectionState, "categories" | "tags">;

interface CopySchema extends DBSchema {
  recipes: { key: string; value: CopiedRecipe };
  state: { key: typeof STATE; value: StoredState };
}
const STATE = "collection";

let opening: Promise<IDBPDatabase<CopySchema>> | undefined;

function open(): Promise<IDBPDatabase<CopySchema>> {
  const forget = () => (opening = undefined);
  opening ??= openDB<CopySchema>(NAME, VERSION, {
    upgrade(db) {
      for (const store of db.objectStoreNames) db.deleteObjectStore(store);
      db.createObjectStore("recipes", { keyPath: "id" });
      db.createObjectStore("state");
    },
    // Another tab has a newer version of the app, or access has ended.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      forget();
    },
    terminated: forget,
  }).catch(async (error: unknown) => {
    forget();
    // An older version of the app came back. Its copy starts from nothing.
    if (error instanceof DOMException && error.name === "VersionError") {
      await deleteDB(NAME);
      return open();
    }
    throw error;
  });
  return opening;
}

export type StoredCopy = { recipes: CopiedRecipe[]; state: StoredState | null };

export async function readCopy(): Promise<StoredCopy> {
  const db = await open();
  const transaction = db.transaction(["recipes", "state"]);
  const [recipes, state] = await Promise.all([
    transaction.objectStore("recipes").getAll(),
    transaction.objectStore("state").get(STATE),
  ]);
  return {
    recipes: recipes.flatMap((recipe) => copiedRecipeSchema.safeParse(recipe).data ?? []),
    state: storedStateSchema.safeParse(state).data ?? null,
  };
}

/** Applies all changes together, or none of them when the storage is full. */
export async function changeCopy({
  put = [],
  remove = [],
  state,
}: {
  put?: CopiedRecipe[];
  remove?: string[];
  state?: StoredState;
}): Promise<void> {
  const db = await open();
  const transaction = db.transaction(["recipes", "state"], "readwrite");
  const recipes = transaction.objectStore("recipes");
  const requests = [
    ...remove.map((id) => recipes.delete(id)),
    ...put.map((recipe) => recipes.put(recipe)),
    ...(state ? [transaction.objectStore("state").put(state, STATE)] : []),
  ];
  // The end of the transaction reports the reason of a failure.
  requests.forEach((request) => void request.catch(() => undefined));
  await transaction.done;
}

export async function emptyCopy(): Promise<void> {
  const db = await open();
  const transaction = db.transaction(["recipes", "state"], "readwrite");
  await Promise.all([
    transaction.objectStore("recipes").clear(),
    transaction.objectStore("state").clear(),
    transaction.done,
  ]);
}
