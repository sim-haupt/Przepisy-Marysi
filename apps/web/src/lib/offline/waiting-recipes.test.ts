import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import {
  readDraft,
  type RecipeDraft,
  waitingDraftName,
  writeDraft,
} from "../recipe-drafts";
import { emptyForm, fingerprint, formFromRecipe, toRecipeInput } from "../recipe-form";
import { checkConnection } from "./connection";
import { refuse, TestCookbook, testRecipe } from "./test-cookbook";
import { holdWaiting, sendWaitingRecipes } from "./waiting-recipes";

let cookbook: TestCookbook;
beforeEach(async () => {
  localStorage.clear();
  cookbook = new TestCookbook();
  await checkConnection();
});

const onSaved = vi.fn();
beforeEach(() => onSaved.mockClear());
const send = () => sendWaitingRecipes(new QueryClient(), onSaved);

const saved = testRecipe(1);
const waiting = { problem: null, allowSimilar: false };

/** The recipe with another name, saved without a connection. */
function writeEdit(): RecipeDraft {
  const draft = {
    form: { ...formFromRecipe(saved), name: "Sernik" },
    recipeId: saved.id,
    base: { version: 1, fingerprint: fingerprint(formFromRecipe(saved)) },
    waiting,
  };
  writeDraft(saved.id, draft);
  return draft;
}
function writeNew(): RecipeDraft {
  const draft = {
    form: { ...emptyForm(), name: "Makowiec" },
    recipeId: testRecipe(9).id,
    base: null,
    waiting,
  };
  writeDraft(waitingDraftName(draft), draft);
  return draft;
}
const writes = () => cookbook.asked.filter((path) => !path.startsWith("GET"));
const problemOf = (draft: RecipeDraft) =>
  readDraft(waitingDraftName(draft))?.waiting?.problem;

it("sends an edit with the version it began with, and forgets it once confirmed", async () => {
  const draft = writeEdit();
  let body: unknown;
  cookbook.recipes = [saved];
  cookbook.intercept = (_path, init) => {
    if (init.method !== "PUT") return undefined;
    body = JSON.parse(init.body as string);
    return Response.json(testRecipe(1, { name: "Sernik", version: 2 }));
  };
  expect(await send()).toBe(true);
  expect(body).toEqual({ version: 1, recipe: toRecipeInput(draft.form) });
  expect(readDraft(saved.id)).toBeNull();
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ name: "Sernik" }),
  );
});

it("keeps everything while there is no connection", async () => {
  const draft = writeNew();
  cookbook.isReachable = false;
  expect(await send()).toBe(false);
  expect(problemOf(draft)).toBeNull();
  expect(onSaved).not.toHaveBeenCalled();
});

it("does not overwrite a recipe that someone has changed", async () => {
  const draft = writeEdit();
  cookbook.recipes = [testRecipe(1, { version: 2, name: "Sernik cioci" })];
  cookbook.intercept = (_path, init) =>
    init.method === "PUT" ? refuse(409, "VERSION_CONFLICT") : undefined;
  expect(await send()).toBe(true);
  expect(problemOf(draft)).toBe("changed");
  // Nothing is tried again before the user has decided.
  await send();
  expect(writes()).toHaveLength(1);
  expect(readDraft(saved.id)?.form.name).toBe("Sernik");
});

it("does not bring back a deleted recipe", async () => {
  const draft = writeEdit();
  cookbook.intercept = (path) =>
    path === "/photos/renew" ? Response.json({ photos: [] }) : undefined;
  await send();
  expect(problemOf(draft)).toBe("deleted");
  expect(writes().filter((path) => path.startsWith("POST /recipes"))).toEqual([]);
});

it("asks the user about a similar recipe and about a refusal", async () => {
  const draft = writeNew();
  cookbook.intercept = (_path, init) =>
    init.method === "POST"
      ? Response.json({
          status: "similar",
          similar: [{ id: saved.id, name: "Makowiec", ingredients: [] }],
        })
      : undefined;
  await send();
  expect(problemOf(draft)).toBe("similar");

  writeNew();
  cookbook.intercept = (_path, init) =>
    init.method === "POST" ? refuse(400, "VALIDATION_FAILED") : undefined;
  await send();
  expect(problemOf(draft)).toBe("refused");
});

it("leaves a recipe alone while its form is open", async () => {
  const release = holdWaiting(waitingDraftName(writeNew()));
  await send();
  expect(cookbook.asked).not.toContain("POST /recipes");
  release();
});
