import { z } from "zod";
import { defineEndpoint } from "./contract";
import { categoryNameSchema, tagNameSchema } from "./names";

/*
 * Categories and tags, together called labels. Deleting one takes it off its recipes and
 * never deletes a recipe.
 */

const labelSchema = z.object({ id: z.uuid(), name: z.string() });

/** A category or a tag. */
export type Label = z.infer<typeof labelSchema>;

const categorySchema = labelSchema.extend({
  /** Published recipes outside the trash. */
  recipeCount: z.int().min(0),
});

export type Category = z.infer<typeof categorySchema>;

/** In the order in which the user sees them everywhere. */
export const categoriesEndpoint = defineEndpoint({
  method: "GET",
  path: "/categories",
  response: z.object({ categories: z.array(categorySchema) }),
});

/** In the order of the Polish alphabet. */
export const tagsEndpoint = defineEndpoint({
  method: "GET",
  path: "/tags",
  response: z.object({ tags: z.array(labelSchema) }),
});

const params = z.object({ id: z.uuid() });

/**
 * The three changes, which work the same for both. A name that another one has, apart from
 * capitals and spaces, is refused with NAME_TAKEN.
 */
function changesOf(path: `/${string}`, name: typeof categoryNameSchema) {
  const itemPath: `/${string}` = `${path}/:id`;
  const body = z.object({ name });
  return {
    create: defineEndpoint({ method: "POST", path, body, response: labelSchema }),
    rename: defineEndpoint({
      method: "PUT",
      path: itemPath,
      params,
      body,
      response: labelSchema,
    }),
    remove: defineEndpoint({
      method: "DELETE",
      path: itemPath,
      params,
      response: z.object({ id: z.uuid() }),
    }),
  };
}

export const categoryChanges = changesOf("/categories", categoryNameSchema);
export const tagChanges = changesOf("/tags", tagNameSchema);
