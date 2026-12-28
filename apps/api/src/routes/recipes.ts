import {
  type Database,
  findRecipes,
  getRecipe,
  listCategories,
  listUsedCategoryIds,
  RecordNotFoundError,
  setFavourite,
} from "@przepisy/database";
import {
  categoriesEndpoint,
  favouriteEndpoint,
  recipeEndpoint,
  RECIPES_PER_PAGE,
  recipesEndpoint,
  type RecipeSummary,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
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
        onlyFavourites: query.favourites === "true",
        order: query.order,
        offset: query.offset,
        limit: RECIPES_PER_PAGE,
      });
      return { recipes: recipes.map(toSummary), total };
    },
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
      return toSummary(recipe);
    },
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

  routes.route({
    method: categoriesEndpoint.method,
    url: categoriesEndpoint.path,
    schema: { response: { 200: categoriesEndpoint.response } },
    handler: async () => {
      const categories = await listCategories(client);
      const used = new Set(await listUsedCategoryIds(client));
      return {
        categories: categories.map(({ id, name }) => ({
          id,
          name,
          isUsed: used.has(id),
        })),
      };
    },
  });
}

function toSummary(recipe: {
  id: string;
  name: string | null;
  isFavourite: boolean;
  categories: { name: string }[];
}): RecipeSummary {
  return {
    id: recipe.id,
    // Only drafts can lack a name.
    name: recipe.name ?? "",
    isFavourite: recipe.isFavourite,
    categories: recipe.categories.map((category) => category.name),
    // The database can already hold photographs, but nothing can store or serve the files.
    photoUrl: null,
  };
}
