import {
  type Database,
  getCollectionRecipes,
  listCategories,
  listRecipes,
  listTags,
} from "@przepisy/database";
import { collectionStateEndpoint, copiedRecipesEndpoint } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "../plugins/validation";
import { toDetails } from "./recipe-response";

/** What a device needs to keep its own copy of the collection. Only for authorized devices. */
export function offlineCopyRoutes(
  app: FastifyInstance,
  { client }: Pick<Database, "client">,
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: collectionStateEndpoint.method,
    url: collectionStateEndpoint.path,
    schema: { response: { 200: collectionStateEndpoint.response } },
    handler: async () => {
      const [recipes, categories, tags] = await Promise.all([
        listRecipes(client, { status: "PUBLISHED" }),
        listCategories(client),
        listTags(client),
      ]);
      return { recipes, categories, tags };
    },
  });

  routes.route({
    method: copiedRecipesEndpoint.method,
    url: copiedRecipesEndpoint.path,
    schema: {
      querystring: copiedRecipesEndpoint.query,
      response: { 200: copiedRecipesEndpoint.response },
    },
    handler: async ({ query }) => {
      const recipes = await getCollectionRecipes(client, query.id);
      return {
        recipes: recipes.map((recipe) => ({
          ...toDetails(recipe),
          createdAt: recipe.createdAt.toISOString(),
        })),
      };
    },
  });
}
