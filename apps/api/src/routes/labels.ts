import {
  createCategory,
  createTag,
  type Database,
  type DatabaseClient,
  deleteCategory,
  deleteTag,
  listCategories,
  listTags,
  renameCategory,
  renameTag,
} from "@przepisy/database";
import {
  categoriesEndpoint,
  categoryChanges,
  type Label,
  tagChanges,
  tagsEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "../plugins/validation";

/** Categories and tags. All routes are closed to unauthorized devices by default. */
export function labelRoutes(app: FastifyInstance, { client }: Pick<Database, "client">) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: categoriesEndpoint.method,
    url: categoriesEndpoint.path,
    schema: { response: { 200: categoriesEndpoint.response } },
    handler: async () => ({ categories: await listCategories(client) }),
  });

  routes.route({
    method: tagsEndpoint.method,
    url: tagsEndpoint.path,
    schema: { response: { 200: tagsEndpoint.response } },
    handler: async () => ({ tags: await listTags(client) }),
  });

  changeRoutes(categoryChanges, {
    create: createCategory,
    rename: renameCategory,
    remove: deleteCategory,
  });
  changeRoutes(tagChanges, { create: createTag, rename: renameTag, remove: deleteTag });

  function changeRoutes(
    { create, rename, remove }: typeof categoryChanges,
    change: {
      create: (db: DatabaseClient, name: string) => Promise<Label>;
      rename: (db: DatabaseClient, id: string, name: string) => Promise<Label>;
      remove: (db: DatabaseClient, id: string) => Promise<void>;
    },
  ) {
    routes.route({
      method: create.method,
      url: create.path,
      schema: { body: create.body, response: { 200: create.response } },
      handler: ({ body }) => change.create(client, body.name),
    });

    routes.route({
      method: rename.method,
      url: rename.path,
      schema: {
        params: rename.params,
        body: rename.body,
        response: { 200: rename.response },
      },
      handler: ({ params, body }) => change.rename(client, params.id, body.name),
    });

    routes.route({
      method: remove.method,
      url: remove.path,
      schema: { params: remove.params, response: { 200: remove.response } },
      handler: async ({ params: { id } }) => {
        await change.remove(client, id);
        return { id };
      },
    });
  }
}
