import {
  type Database,
  ensureTags,
  findRecipes,
  findSimilarRecipes,
  getRecipe,
  inTransaction,
  type Media,
  publishNewRecipe,
  type Recipe,
  type RecipeChange,
  RecordNotFoundError,
  setFavourite,
  suggest,
  type Transaction,
  updateRecipe,
} from "@przepisy/database";
import {
  createRecipeEndpoint,
  favouriteEndpoint,
  type RecipeDetails,
  recipeEndpoint,
  type RecipeInput,
  RECIPES_PER_PAGE,
  recipesEndpoint,
  type RecipeSummary,
  suggestionsEndpoint,
  updateRecipeEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { toPhoto } from "../photos/photo-response";
import type { ZodTypeProvider } from "../plugins/validation";

/** The recipe collection. All routes are closed to unauthorized devices by default. */
export function recipeRoutes(app: FastifyInstance, { client }: Pick<Database, "client">) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: recipesEndpoint.method,
    url: recipesEndpoint.path,
    schema: {
      querystring: recipesEndpoint.query,
      response: { 200: recipesEndpoint.response },
    },
    handler: async ({ query }) => {
      const { recipes, total } = await findRecipes(client, {
        search: query.search,
        categoryIds: query.category,
        tagIds: query.tag,
        onlyFavourites: query.favourites === "true",
        order: query.order,
        offset: query.offset,
        limit: RECIPES_PER_PAGE,
      });
      return { recipes: recipes.map(toSummary), total };
    },
  });

  routes.route({
    method: suggestionsEndpoint.method,
    url: suggestionsEndpoint.path,
    schema: {
      querystring: suggestionsEndpoint.query,
      response: { 200: suggestionsEndpoint.response },
    },
    handler: ({ query }) => suggest(client, query.text),
  });

  routes.route({
    method: recipeEndpoint.method,
    url: recipeEndpoint.path,
    schema: { params: recipeEndpoint.params, response: { 200: recipeEndpoint.response } },
    handler: async ({ params }) => {
      const recipe = await getRecipe(client, params.id);
      if (recipe.deletedAt || recipe.status !== "PUBLISHED") {
        throw new RecordNotFoundError(`Recipe ${params.id} is not in the collection`);
      }
      return toDetails(recipe);
    },
  });

  routes.route({
    method: createRecipeEndpoint.method,
    url: createRecipeEndpoint.path,
    schema: {
      body: createRecipeEndpoint.body,
      response: { 200: createRecipeEndpoint.response },
    },
    handler: async ({ body: { id, recipe, allowSimilar } }) => {
      if (!allowSimilar) {
        const ingredients = recipe.ingredientGroups.flatMap((group) =>
          group.ingredients.map(({ text }) => text),
        );
        const similar = await findSimilarRecipes(
          client,
          { name: recipe.name, ingredients },
          // A repeated request finds the recipe that the first one saved.
          { exceptId: id },
        );
        if (similar.length > 0) return { status: "similar" as const, similar };
      }
      const saved = await inTransaction(client, async (tx) =>
        publishNewRecipe(tx, id, await toChange(tx, recipe)),
      );
      return { status: "saved" as const, recipe: toDetails(saved) };
    },
  });

  routes.route({
    method: updateRecipeEndpoint.method,
    url: updateRecipeEndpoint.path,
    schema: {
      params: updateRecipeEndpoint.params,
      body: updateRecipeEndpoint.body,
      response: { 200: updateRecipeEndpoint.response },
    },
    handler: ({ params, body }) =>
      inTransaction(client, async (tx) =>
        toDetails(
          await updateRecipe(
            tx,
            params.id,
            body.version,
            await toChange(tx, body.recipe),
          ),
        ),
      ),
  });

  routes.route({
    method: favouriteEndpoint.method,
    url: favouriteEndpoint.path,
    schema: {
      params: favouriteEndpoint.params,
      body: favouriteEndpoint.body,
      response: { 200: favouriteEndpoint.response },
    },
    handler: async ({ params, body }) =>
      toSummary(await setFavourite(client, params.id, body.isFavourite)),
  });
}

/** Creates missing tags. In the same transaction, so that a failed save leaves none behind. */
async function toChange(
  tx: Transaction,
  { tags, dishPhotoId, originalPhotoIds, ...recipe }: RecipeInput,
): Promise<RecipeChange> {
  return {
    ...recipe,
    tagIds: await ensureTags(tx, tags),
    photos: { dishPhotoId, originalPhotoIds },
  };
}

function toDetails(recipe: Recipe): RecipeDetails {
  return {
    ...toSummary(recipe),
    version: recipe.version,
    categoryIds: recipe.categories.map((category) => category.id),
    tags: recipe.tags.map((tag) => tag.name),
    ingredientGroups: recipe.ingredientGroups,
    steps: recipe.steps,
    tips: recipe.tips.map((tip) => tip.text),
    personalNotes: recipe.personalNotes,
    originalPhotos: recipe.originalPhotos.map(toPhoto),
  };
}

function toSummary(recipe: {
  id: string;
  name: string | null;
  isFavourite: boolean;
  categories: { name: string }[];
  dishPhoto: Media | null;
}): RecipeSummary {
  return {
    id: recipe.id,
    // Only drafts can lack a name.
    name: recipe.name ?? "",
    isFavourite: recipe.isFavourite,
    categories: recipe.categories.map((category) => category.name),
    dishPhoto: recipe.dishPhoto && toPhoto(recipe.dishPhoto),
  };
}
