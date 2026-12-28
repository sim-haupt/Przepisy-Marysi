import { z } from "zod";
import { defineEndpoint } from "./contract";
import { MAX_ORIGINAL_PHOTOS } from "./photos";

/*
 * Reading recipes from photographs and pasted text. It runs as a job, because it can take
 * minutes. The result is only a suggestion: nothing here ever becomes a recipe by itself.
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
  /** What is uncertain. "recipe" when the exact place is not known. */
  part: z.enum(["name", "group", "ingredient", "step", "tip", "recipe"]),
  /** The group or line. Null for the name and the recipe. */
  id: z.uuid().nullable(),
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

export const recognitionSchema = z.object({
  id: z.uuid(),
  status: recognitionStatusSchema,
  /** Why the last attempt failed. */
  errorCode: recognitionErrorSchema.nullable(),
  /** In the order of the pages. */
  photoIds: z.array(z.uuid()),
  text: z.string().nullable(),
  /** Remarks of the AI about the whole material, in Polish. */
  warnings: z.array(z.string()),
  /** One for each recipe that was found. Can be empty. */
  drafts: z.array(
    z.object({
      id: z.uuid(),
      status: z.enum(["PENDING_REVIEW", "SAVED", "DISCARDED"]),
      photoIds: z.array(z.uuid()),
      content: importDraftContentSchema,
    }),
  ),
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
