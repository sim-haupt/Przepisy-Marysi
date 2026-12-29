import type { Photo, RecipeDetails } from "@przepisy/shared";
import { recipeInputSchema } from "@przepisy/shared";
import { describe, expect, it } from "vitest";
import {
  dishImageRecipe,
  editLine,
  emptyForm,
  findErrors,
  fingerprint,
  formFromRecipe,
  type IngredientGroup,
  type Line,
  type LineKind,
  moveIngredient,
  moveLine,
  newLine,
  photoIds,
  placePhoto,
  type RecipeForm,
  suggestTags,
  removeGroup,
  restoreIngredient,
  toRecipeInput,
  updatePhotos,
  withoutPhotos,
  withRequiredFields,
  withTag,
} from "./recipe-form";

const line = (id: string, text = id): Line => ({ id, text });
const group = (id: string, name: string | null, ...ids: string[]): IngredientGroup => ({
  id,
  name,
  ingredients: ids.map((item) => line(item)),
});
const shape = (groups: IngredientGroup[]) =>
  groups.map(({ name, ingredients }) => [name, ...ingredients.map(({ text }) => text)]);

describe("typing and pasting", () => {
  function edit(old: string, next: string, kind: LineKind) {
    const result = editLine([line("a", old), line("z")], "a", next, kind);
    expect(result.lines[0]!.id).toBe("a");
    expect(result.lines.at(-1)).toEqual(line("z"));
    return result.lines.slice(0, -1).map(({ text }) => text);
  }

  it("keeps ordinary typing exactly as it is", () => {
    expect(edit("mąk", "mąka ", "ingredient")).toEqual(["mąka "]);
    expect(edit("Piec", "Piec 45", "step")).toEqual(["Piec 45"]);
  });

  it("makes one ingredient of each pasted line, without list marks", () => {
    expect(
      edit("", "- 300 g mąki\r\n• 2 jajka\n\n  1.5 kg jabłek \n", "ingredient"),
    ).toEqual(["300 g mąki", "2 jajka", "1.5 kg jabłek"]);
    // The first pasted line repeats the text that it replaces.
    expect(edit("mąka", "mąka\ncukier", "ingredient")).toEqual(["mąka", "cukier"]);
  });

  it("starts a new ingredient with Enter, but only after a filled one", () => {
    expect(edit("mąka", "mąka\n", "ingredient")).toEqual(["mąka", ""]);
    expect(edit("mąkasól", "mąka\nsól", "ingredient")).toEqual(["mąka", "sól"]);
    expect(edit("", "\n", "ingredient")).toEqual([""]);
  });

  it("keeps the identity of an ingredient that Enter moves down", () => {
    const { lines, focusId } = editLine([line("a", "mąka")], "a", "\nmąka", "ingredient");
    expect(lines).toEqual([line(expect.any(String) as string, ""), line("a", "mąka")]);
    expect(focusId).toBe("a");
  });

  it("splits pasted steps and drops their numbers", () => {
    expect(edit("", "1. Wymieszać.\n2) Piec 45 minut.\n10. Podać.", "step")).toEqual([
      "Wymieszać.",
      "Piec 45 minut.",
      "Podać.",
    ]);
    expect(edit("Najpierw: ", "Najpierw: ubić.\nPiec.", "step")).toEqual([
      "Najpierw: ubić.",
      "Piec.",
    ]);
  });

  it("keeps a line break that was typed inside a step", () => {
    expect(edit("Piec.", "Piec.\n", "step")).toEqual(["Piec.\n"]);
    expect(edit("Piec.\n", "Piec.\nS", "step")).toEqual(["Piec.\nS"]);
  });

  it("names the last new line, which gets the focus", () => {
    const { lines, focusId, added } = editLine([line("a", "")], "a", "x\ny\nz", "step");
    expect(added).toBe(2);
    expect(focusId).toBe(lines.at(-1)!.id);
  });
});

describe("order and groups", () => {
  const groups = [group("1", null, "a", "b"), group("2", "Krem", "c")];

  it("moves lines and stops at both ends", () => {
    const lines = [line("a"), line("b"), line("c")];
    expect(moveLine(lines, "b", "up").map(({ id }) => id)).toEqual(["b", "a", "c"]);
    expect(moveLine(lines, "b", "down").map(({ id }) => id)).toEqual(["a", "c", "b"]);
    expect(moveLine(lines, "a", "up")).toBe(lines);
    expect(moveLine(lines, "c", "down")).toBe(lines);
  });

  it("moves an ingredient from one group into the next", () => {
    expect(shape(moveIngredient(groups, "b", "down"))).toEqual([
      [null, "a"],
      ["Krem", "b", "c"],
    ]);
    expect(shape(moveIngredient(groups, "c", "up"))).toEqual([
      [null, "a", "b", "c"],
      ["Krem"],
    ]);
    expect(moveIngredient(groups, "a", "up")).toBe(groups);
    expect(moveIngredient(groups, "c", "down")).toBe(groups);
  });

  it("keeps the ingredients of a removed group", () => {
    expect(shape(removeGroup(groups, "2"))).toEqual([[null, "a", "b", "c"]]);
    expect(shape(removeGroup([group("1", "Ciasto", "a")], "1"))).toEqual([[null, "a"]]);
  });

  it("puts a removed ingredient back, also when its group is gone", () => {
    const place = { groupId: "2", index: 0 };
    expect(shape(restoreIngredient(groups, line("x"), place))[1]).toEqual([
      "Krem",
      "x",
      "c",
    ]);
    expect(
      shape(restoreIngredient([groups[0]!], line("x"), { groupId: "2", index: 9 })),
    ).toEqual([[null, "a", "b", "x"]]);
  });
});

const id = (number: number) =>
  `0198f1f4-0000-7000-8000-${String(number).padStart(12, "0")}`;

const saved: RecipeDetails = {
  id: id(1),
  name: "Placek",
  isFavourite: false,
  categories: [],
  dishPhoto: null,
  version: 3,
  categoryIds: [id(2)],
  tags: ["Wigilia"],
  ingredientGroups: [
    { id: id(3), name: null, ingredients: [{ id: id(4), text: "mąka" }] },
    { id: id(5), name: "Krem", ingredients: [{ id: id(6), text: "mleko" }] },
  ],
  steps: [{ id: id(7), text: "Studzić\n10 min." }],
  tips: ["Zimne masło.", "Ciepłe\nmleko."],
  personalNotes: "Od cioci.",
  originalPhotos: [],
};

describe("what is saved", () => {
  it("is the same recipe when nothing was changed", () => {
    const { name, ingredientGroups, steps, tips, personalNotes, categoryIds, tags } =
      saved;
    const input = toRecipeInput(formFromRecipe(saved));
    expect(input).toEqual({
      name,
      ingredientGroups,
      steps,
      tips,
      personalNotes,
      categoryIds,
      tags,
      dishPhotoId: null,
      originalPhotoIds: [],
    });
    expect(recipeInputSchema.parse(input)).toEqual(input);
  });

  it("leaves out empty lines and includes a tag that was only typed", () => {
    const form: RecipeForm = {
      ...emptyForm(),
      name: " Placek ",
      groups: [group("1", ""), group("2", null, "mąka", " "), group("3", " Krem ")],
      steps: [line("s", " Piec. "), line("t", "")],
      newTag: " Od  babci ",
    };
    expect(toRecipeInput(form)).toMatchObject({
      name: "Placek",
      ingredientGroups: [
        { id: "2", name: null, ingredients: [{ id: "mąka", text: "mąka" }] },
        { id: "3", name: "Krem", ingredients: [] },
      ],
      steps: [{ id: "s", text: "Piec." }],
      tips: [],
      personalNotes: null,
      tags: ["Od babci"],
    });
  });

  it("has one fingerprint for every empty form", () => {
    expect(fingerprint(emptyForm())).toBe(fingerprint(emptyForm()));
    expect(fingerprint({ ...emptyForm(), tips: "x" })).not.toBe(fingerprint(emptyForm()));
  });
});

it("adds a tag once, with the spelling that it already has", () => {
  const form = { ...emptyForm(), newTag: "wigilia " };
  const once = withTag(form, ["Wigilia"]);
  expect(once).toMatchObject({ tags: ["Wigilia"], newTag: "" });
  expect(withTag({ ...once, newTag: "WIGILIA" })).toMatchObject({ tags: ["Wigilia"] });
});

it("suggests existing tags that fit and are not chosen yet", () => {
  const known = [
    "Boże Narodzenie",
    "Na święta",
    "Od babci",
    "Święta",
    "Świąteczne",
    "żur",
  ];
  const typed = (newTag: string, tags: string[] = []) =>
    suggestTags({ ...emptyForm(), newTag, tags }, known);
  expect(typed(" SWIE")).toEqual(["Na święta", "Święta"]);
  // A word that starts like this comes before one that only contains it.
  expect(typed("z")).toEqual(["żur", "Boże Narodzenie", "Świąteczne"]);
  expect(typed("święta", ["ŚWIĘTA"])).toEqual(["Na święta"]);
  expect(typed("xyz")).toEqual([]);
  expect(typed("")).toEqual(known);
  const many = Array.from({ length: 20 }, (_, index) => `Tag ${index}`);
  expect(suggestTags(emptyForm(), many)).toHaveLength(8);
});

it("does not see a change in another order of categories and tags", () => {
  const form = { ...emptyForm(), categoryIds: ["a", "b"], tags: ["x", "y"] };
  const other = { ...form, categoryIds: ["b", "a"], tags: ["y", "x"] };
  expect(fingerprint(other)).toBe(fingerprint(form));
});

it("points to everything that is missing or too long", () => {
  const empty = withRequiredFields({
    ...emptyForm(),
    groups: [group("1", null)],
    steps: [],
  });
  expect(findErrors(empty)).toEqual({
    name: "Wpisz nazwę przepisu.",
    lines: {
      [empty.groups[0]!.ingredients[0]!.id]: "Wpisz co najmniej jeden składnik.",
    },
  });
  const form = formFromRecipe(saved);
  expect(findErrors(form)).toBeNull();
  expect(findErrors({ ...form, steps: [] })).toBeNull();
  expect(findErrors({ ...form, steps: [line("s", " ")] })).toBeNull();
  const long = {
    ...form,
    groups: [{ ...form.groups[0]!, ingredients: [line("a", "x".repeat(501))] }],
  };
  expect(findErrors(long)?.lines.a).toMatch(/za długi/);
});

describe("photographs", () => {
  const photo = (number: number, role: Photo["role"] = "ORIGINAL"): Photo => ({
    id: id(number),
    role,
    rotation: 0,
    images: [{ url: `/photos/${number}`, width: 30, height: 40 }],
    originalUrl: `/photos/${number}/original`,
  });
  const places = [
    { id: "a", photo: photo(1) },
    { id: "b", photo: null },
    { id: "c", photo: photo(3) },
  ];

  it("are saved in the order of the pages, without those still on their way", () => {
    const form = { ...emptyForm(), dishPhoto: photo(9, "DISH"), originalPhotos: places };
    expect(toRecipeInput(form)).toMatchObject({
      dishPhotoId: id(9),
      originalPhotoIds: [id(1), id(3)],
    });
    expect(photoIds(form)).toEqual([id(9), id(1), id(3)]);
  });

  it("take their own place, whatever arrives first", () => {
    expect(placePhoto(places, "b", photo(2))[1]).toEqual({ id: "b", photo: photo(2) });
    // Taken again.
    expect(placePhoto(places, "a", photo(4))[0]).toEqual({ id: "a", photo: photo(4) });
    // Removed meanwhile.
    expect(placePhoto(places, "z", photo(4))).toEqual(places);
  });

  it("are not added twice, and a second copy never removes another page", () => {
    expect(placePhoto(places, "b", photo(1))).toEqual([places[0], places[2]]);
    expect(placePhoto(places, "c", photo(1))).toEqual(places);
  });

  it("show their newest state, and disappear when they were deleted", () => {
    const form = { ...emptyForm(), dishPhoto: photo(9, "DISH"), originalPhotos: places };
    const turned = { ...photo(3), rotation: 90 as const };
    expect(updatePhotos(form, [turned]).originalPhotos[2]!.photo).toEqual(turned);
    // Turning does not count as a change of the recipe.
    expect(fingerprint(updatePhotos(form, [turned]))).toBe(fingerprint(form));
    const left = withoutPhotos(form, new Set([id(9), id(1)]));
    expect(left.dishPhoto).toBeNull();
    expect(left.originalPhotos).toEqual([places[1], places[2]]);
  });
});

describe("what a photograph is generated from", () => {
  const written = {
    ...emptyForm(),
    name: " Sernik ",
    groups: [
      { id: "a", name: "Spód", ingredients: [newLine("masło "), newLine("")] },
      { id: "b", name: "Pusta", ingredients: [newLine("")] },
    ],
  };

  it("is the text of the recipe, without empty lines and without notes", () => {
    const form = { ...written, tips: "Podać na zimno", personalNotes: "Od cioci" };
    expect(dishImageRecipe(form)).toEqual({
      name: "Sernik",
      ingredientGroups: [{ name: "Spód", ingredients: ["masło"] }],
      steps: [],
      tips: ["Podać na zimno"],
    });
  });

  it("needs a name and an ingredient", () => {
    expect(dishImageRecipe({ ...written, name: " " })).toBeNull();
    expect(dishImageRecipe({ ...emptyForm(), name: "Sernik" })).toBeNull();
  });
});
