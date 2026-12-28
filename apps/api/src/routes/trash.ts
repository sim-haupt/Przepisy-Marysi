import {
  type Database,
  deleteFromTrash,
  listTrash,
  moveRecipeToTrash,
  restoreRecipe,
} from "@przepisy/database";
import {
  deleteForeverEndpoint,
  restoreRecipeEndpoint,
  trashEnd,
  trashEndpoint,
  trashRecipeEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { toPhoto } from "../photos/photo-response";
import type { ZodTypeProvider } from "../plugins/validation";

/** Deleting recipes and bringing them back. Only for authorized devices. */
export function trashRoutes(app: FastifyInstance, { client }: Pick<Database, "client">) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: trashRecipeEndpoint.method,
    url: trashRecipeEndpoint.path,
    schema: {
      params: trashRecipeEndpoint.params,
      response: { 200: trashRecipeEndpoint.response },
    },
    handler: async ({ params }) => {
      const { id } = await moveRecipeToTrash(client, params.id);
      return { id };
    },
  });

  routes.route({
    method: trashEndpoint.method,
    url: trashEndpoint.path,
    schema: { response: { 200: trashEndpoint.response } },
    handler: async () => ({
      recipes: (await listTrash(client)).map(({ id, name, photo, deletedAt }) => ({
        id,
        // Only drafts can lack a name.
        name: name ?? "",
        photo: photo && toPhoto(photo),
        deletedAt: deletedAt.toISOString(),
        deleteAfter: trashEnd(deletedAt).toISOString(),
      })),
    }),
  });

  routes.route({
    method: restoreRecipeEndpoint.method,
    url: restoreRecipeEndpoint.path,
    schema: {
      params: restoreRecipeEndpoint.params,
      body: restoreRecipeEndpoint.body,
      response: { 200: restoreRecipeEndpoint.response },
    },
    handler: async ({ params }) => {
      const { id } = await restoreRecipe(client, params.id);
      return { id };
    },
  });

  routes.route({
    method: deleteForeverEndpoint.method,
    url: deleteForeverEndpoint.path,
    schema: {
      params: deleteForeverEndpoint.params,
      response: { 200: deleteForeverEndpoint.response },
    },
    handler: async ({ params }) => {
      await deleteFromTrash(client, params.id);
      return { id: params.id };
    },
  });
}
