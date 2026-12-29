import { z } from "zod";
import { defineEndpoint } from "./contract";
import { MAX_ORIGINAL_PHOTOS, photoSchema } from "./photos";
import { recipeInputSchema } from "./recipe";
import { recipeDetailsSchema, similarRecipeSchema } from "./recipe-collection";

/*
 * Reading recipes from photographs and pasted text. It runs as a job, because it can take
 * minutes. The result is only a suggestion. It becomes a recipe in two steps: the user reviews
 * a draft, which stores the reviewed recipe beside it, and then saves it.
 */

/** Stands in a text where something could not be read. */
export const UNREADABLE_MARK = "[?]";

/** Far above any real recipe. The form explains the limits of a saved recipe. */
const MAX_TEXT = 20_000;
const MAX_LINES = 500;

/** The longest text that can be pasted, in characters. */
export const MAX_RECOGNITION_TEXT = 100_000;

const text = z.string().trim().min(1).max(MAX_TEXT);

/** The ids stay the same while the user reorders and corrects the lines. */
const lineSchema = z.object({ id: z.uuid(), text });

export const uncertaintySchema = z.object({
  /** The review names what it has settled by this id. */
  id: z.uuid(),
  /** What is uncertain. "recipe" when the exact place is not known. */
  part: z.enum(["name", "group", "ingredient", "step", "tip", "recipe"]),
  /** The group or line. Null for the name and the recipe. */
  lineId: z.uuid().nullable(),
  /** The photograph that shows it. Null for a text, or when the AI did not say it. */
  photoId: z.uuid().nullable(),
  /** What can be seen in the original. Empty if nothing can be made out. */
  originalFragment: z.string(),
  suggestedReading: z.string().nullable(),
  /** A short explanation in Polish. */
  reason: z.string(),
});

export type Uncertainty = z.infer<typeof uncertaintySchema>;

export const draftProblemSchema = z.enum([
  "NAME_MISSING",
  "INGREDIENTS_MISSING",
  /** Only in drafts from before 2026-12-29. A recipe may have no steps, so nobody is told. */
  "STEPS_MISSING",
  /** The AI did not say correctly which photographs show the recipe. All of them are linked. */
  "PHOTOS_UNCLEAR",
]);

export type DraftProblem = z.infer<typeof draftProblemSchema>;

/**
 * A recipe found by the AI, before the user reviews it. Any part can be missing. A text without
 * an uncertainty can be wrong too: the AI does not notice all of its mistakes.
 */
export const importDraftContentSchema = z.object({
  name: text.nullable(),
  ingredientGroups: z
    .array(
      z.object({
        id: z.uuid(),
        name: text.nullable(),
        ingredients: z.array(lineSchema).max(MAX_LINES),
      }),
    )
    .max(MAX_LINES),
  steps: z.array(lineSchema).max(MAX_LINES),
  tips: z.array(lineSchema).max(MAX_LINES),
  uncertainties: z.array(uncertaintySchema),
  /** What was missing or wrong in the answer of the AI. */
  problems: z.array(draftProblemSchema),
});

export type ImportDraftContent = z.infer<typeof importDraftContentSchema>;

export const recognitionStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  /** Failed for a reason that may pass. It runs again by itself. */
  "RETRYABLE",
  "SUCCEEDED",
  /** Failed for good. */
  "FAILED",
]);

export type RecognitionStatus = z.infer<typeof recognitionStatusSchema>;

export const recognitionErrorSchema = z.enum([
  /** OpenAI cannot be reached, is overloaded or has failed. */
  "SERVICE_UNAVAILABLE",
  "TIMED_OUT",
  /** The answer does not match the schema. */
  "RESULT_INVALID",
  /** OpenAI no longer knows the request that was running. */
  "RESULT_LOST",
  /** The answer was cut off at its largest length. */
  "RESULT_TOO_LONG",
  /** The model or a filter refused the content. */
  "REFUSED",
  /** OpenAI does not accept the request, such as an image or a setting. */
  "REQUEST_REJECTED",
  /** The key or the name of the model is wrong. */
  "NOT_CONFIGURED",
  "QUOTA_EXHAUSTED",
  "PHOTO_UNAVAILABLE",
  /** The API stopped several times while it worked on this job. */
  "INTERRUPTED",
  "INTERNAL_ERROR",
]);

export type RecognitionErrorCode = z.infer<typeof recognitionErrorSchema>;

const draftSchema = z.object({
  id: z.uuid(),
  status: z.enum([
    "PENDING_REVIEW",
    /** Published. `recipeId` names the recipe, unless it has been deleted since. */
    "SAVED",
    /** The user does not want it. */
    "DISCARDED",
  ]),
  photoIds: z.array(z.uuid()),
  /** What the AI has read, or what the user made of it by merging and splitting. */
  content: importDraftContentSchema,
  /** The recipe as the user has checked it. Only this can be saved. Null before the review. */
  review: recipeInputSchema.nullable(),
  recipeId: z.uuid().nullable(),
});

export type RecognitionDraft = z.infer<typeof draftSchema>;

export const recognitionSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  status: recognitionStatusSchema,
  /** Why the last attempt failed. */
  errorCode: recognitionErrorSchema.nullable(),
  /** In the order of the pages. */
  photoIds: z.array(z.uuid()),
  /** All photographs of the job and of its drafts. */
  photos: z.array(photoSchema),
  text: z.string().nullable(),
  /** Remarks of the AI about the whole material, in Polish. */
  warnings: z.array(z.string()),
  /** One for each recipe that was found. Can be empty. */
  drafts: z.array(draftSchema),
});

export type Recognition = z.infer<typeof recognitionSchema>;

/**
 * Starts reading, or returns the job that already has the same photographs in the same order,
 * or the same text. Its id can then differ from the one in the request.
 */
export const startRecognitionEndpoint = defineEndpoint({
  method: "POST",
  path: "/recognitions",
  body: z.object({
    /** Chosen by the caller, so that a repeated request cannot start a second job. */
    id: z.uuid(),
    source: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("photos"),
        /** Uploaded originals, in the order of the pages. */
        photoIds: z
          .array(z.uuid())
          .min(1)
          .max(MAX_ORIGINAL_PHOTOS)
          .refine((ids) => new Set(ids).size === ids.length, {
            message: "A photograph can be used only once",
          }),
      }),
      z.object({
        kind: z.literal("text"),
        text: z.string().trim().min(1).max(MAX_RECOGNITION_TEXT),
      }),
    ]),
  }),
  response: recognitionSchema,
});

export const recognitionEndpoint = defineEndpoint({
  method: "GET",
  path: "/recognitions/:id",
  params: z.object({ id: z.uuid() }),
  response: recognitionSchema,
});

const recognitionIdSchema = z.object({ id: z.uuid() });
const draftIdSchema = recognitionIdSchema.extend({ draftId: z.uuid() });

/** What the user has not finished yet, the newest first. */
export const openRecognitionsEndpoint = defineEndpoint({
  method: "GET",
  path: "/recognitions",
  response: z.object({ recognitions: z.array(recognitionSchema) }),
});

/** Reads the same material again after a failure, or at once instead of later. */
export const retryRecognitionEndpoint = defineEndpoint({
  method: "POST",
  path: "/recognitions/:id/retry",
  params: recognitionIdSchema,
  body: z.object({}),
  response: recognitionSchema,
});

/** The user does not want the rest of it. Saved recipes and photographs stay. */
export const closeRecognitionEndpoint = defineEndpoint({
  method: "POST",
  path: "/recognitions/:id/close",
  params: recognitionIdSchema,
  body: z.object({}),
  response: recognitionSchema,
});

/**
 * Puts new drafts in the place of others: one for several to merge them, several for one to
 * split it. Without `replaces`, it adds a draft to a job that has found nothing. The new drafts
 * have to be reviewed like all others. Sending the same request again changes nothing.
 */
export const replaceDraftsEndpoint = defineEndpoint({
  method: "POST",
  path: "/recognitions/:id/drafts",
  params: recognitionIdSchema,
  body: z.object({
    replaces: z.array(z.uuid()).max(50),
    /** Uncertainties of the replaced drafts that the user has dealt with. */
    settled: z.array(z.uuid()),
    drafts: z
      .array(
        z.object({
          id: z.uuid(),
          photoIds: z.array(z.uuid()).max(MAX_ORIGINAL_PHOTOS),
          content: importDraftContentSchema,
        }),
      )
      .min(1)
      .max(10),
  }),
  response: recognitionSchema,
});

/**
 * Stores a recipe that the user has checked. Refused while an uncertainty of the draft is not
 * in `settled`: confirmed, corrected or removed.
 */
export const reviewDraftEndpoint = defineEndpoint({
  method: "PUT",
  path: "/recognitions/:id/drafts/:draftId/review",
  params: draftIdSchema,
  body: z.object({ recipe: recipeInputSchema, settled: z.array(z.uuid()) }),
  response: recognitionSchema,
});

/** Leaves a found recipe out, or takes it back in. */
export const excludeDraftEndpoint = defineEndpoint({
  method: "PUT",
  path: "/recognitions/:id/drafts/:draftId/exclusion",
  params: draftIdSchema,
  body: z.object({ isExcluded: z.boolean() }),
  response: recognitionSchema,
});

/** What a reviewed draft resembles. */
const similarDraftSchema = z.object({
  draftId: z.uuid(),
  name: z.string(),
  /** Recipes in the cookbook. */
  recipes: z.array(similarRecipeSchema),
  /** Names of others that would be saved in the same moment. */
  drafts: z.array(z.string()),
});

export type SimilarDraft = z.infer<typeof similarDraftSchema>;

/**
 * Publishes reviewed drafts, all or none. A draft without a review is refused. One that is
 * saved already is answered with its recipe and not saved again.
 */
export const saveDraftsEndpoint = defineEndpoint({
  method: "POST",
  path: "/recognitions/:id/save",
  params: recognitionIdSchema,
  body: z.object({
    draftIds: z.array(z.uuid()).min(1).max(50),
    /** The user has seen the similar recipes and wants to save anyway. */
    allowSimilar: z.boolean(),
  }),
  response: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("saved"),
      recognition: recognitionSchema,
      recipes: z.array(recipeDetailsSchema),
    }),
    /** Nothing was saved. */
    z.object({ status: z.literal("similar"), similar: z.array(similarDraftSchema) }),
  ]),
});
