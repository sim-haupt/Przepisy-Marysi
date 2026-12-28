import { beforeEach, expect, it } from "vitest";
import {
  changeLabelsInDrafts,
  readDraft,
  readKeptRecipes,
  type RecipeDraft,
  waitingDraftName,
  writeDraft,
} from "./recipe-drafts";
import { emptyForm, fingerprint } from "./recipe-form";

beforeEach(() => localStorage.clear());

const id = (number: number) => `0198f1f4-0000-7000-8000-00000000000${number}`;

it("applies a changed label to the form and to what the form started with", () => {
  const saved = {
    ...emptyForm(),
    name: "Sernik",
    categoryIds: [id(1)],
    tags: ["Wigilia"],
  };
  const edit: RecipeDraft = {
    form: { ...saved, name: "Sernik babci", tags: ["Wigilia", "Nowy"] },
    base: { version: 2, fingerprint: fingerprint(saved) },
    recipeId: id(2),
  };
  writeDraft(id(2), edit);
  writeDraft("new", { form: { ...saved, tips: "x" }, base: null, recipeId: id(3) });

  changeLabelsInDrafts(({ tags }) => ({
    categoryIds: [],
    tags: tags.map((tag) => (tag === "Wigilia" ? "Święta" : tag)),
  }));

  const changed = readDraft(id(2))!;
  expect(changed.form).toEqual({
    ...edit.form,
    categoryIds: [],
    tags: ["Święta", "Nowy"],
  });
  // The recipe as the API returns it now. The form must not see a foreign change in it.
  const now = { ...saved, categoryIds: [], tags: ["Święta"] };
  expect(changed.base).toEqual({ version: 2, fingerprint: fingerprint(now) });
  expect(readDraft("new")).toMatchObject({ form: { tags: ["Święta"], tips: "x" } });
});

it("forgets photographs whose files were still on their way", () => {
  const form = {
    ...emptyForm(),
    name: "Sernik",
    originalPhotos: [{ id: "a", photo: null }],
  };
  writeDraft("new", { form, base: null, recipeId: id(1) });
  expect(readDraft("new")!.form.originalPhotos).toEqual([]);
});

it("reads drafts from before there were photographs", () => {
  const form = { ...emptyForm(), dishPhoto: undefined, originalPhotos: undefined };
  localStorage.setItem(
    "recipe-draft:new",
    JSON.stringify({ form, base: null, recipeId: id(1) }),
  );
  expect(readDraft("new")!.form).toMatchObject({ dishPhoto: null, originalPhotos: [] });
});

it("keeps apart what is unfinished and what waits for a connection", () => {
  const draft = { form: { ...emptyForm(), name: "Sernik" }, base: null, recipeId: id(1) };
  const waiting = { problem: null, allowSimilar: false };
  writeDraft("new", draft);
  writeDraft(waitingDraftName(draft), { ...draft, waiting });
  writeDraft(id(2), {
    ...draft,
    recipeId: id(2),
    base: { version: 1, fingerprint: "" },
  });
  expect(readKeptRecipes()).toEqual([
    { name: `new:${id(1)}`, draft: { ...draft, waiting } },
  ]);
});

it("does not touch a draft from a newer version of the app", () => {
  const stored = JSON.stringify({ version: 99, something: "else" });
  localStorage.setItem("recipe-draft:new", stored);
  expect(readDraft("new")).toBeNull();
  expect(localStorage.getItem("recipe-draft:new")).toBe(stored);
});
