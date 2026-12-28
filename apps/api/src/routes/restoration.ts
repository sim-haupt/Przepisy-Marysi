import {
  beginRestorationEndpoint,
  endRestorationEndpoint,
  RESTORATION_PART_BYTES,
  restorationEndpoint,
  restorationUpload,
  startRestorationEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { RestorationService } from "../backup/restoration-service";
import { AppError } from "../lib/app-error";
import type { ZodTypeProvider } from "../plugins/validation";

/** Bringing recipes back from a backup. Only for authorized devices. */
export async function restorationRoutes(
  app: FastifyInstance,
  restoration: RestorationService,
) {
  // In a scope of its own, so that no other route accepts files.
  await app.register((scope, _options, done) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "application/octet-stream",
      { parseAs: "buffer", bodyLimit: RESTORATION_PART_BYTES },
      (_request, body, done) => done(null, body),
    );
    scope.withTypeProvider<ZodTypeProvider>().route({
      method: "PUT",
      url: restorationUpload.path,
      bodyLimit: RESTORATION_PART_BYTES,
      schema: {
        params: restorationUpload.params,
        querystring: restorationUpload.query,
        response: { 200: restorationUpload.response },
      },
      handler: ({ params, query, body }) => {
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new AppError("BAD_REQUEST", "The request contains no part of a file");
        }
        return restoration.upload(params.id, query.offset, body);
      },
    });
    done();
  });

  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: restorationEndpoint.method,
    url: restorationEndpoint.path,
    schema: { response: { 200: restorationEndpoint.response } },
    handler: () => Promise.resolve({ restoration: restoration.current() }),
  });

  routes.route({
    method: beginRestorationEndpoint.method,
    url: beginRestorationEndpoint.path,
    schema: {
      body: beginRestorationEndpoint.body,
      response: { 200: beginRestorationEndpoint.response },
    },
    handler: ({ body }) => restoration.begin(body.byteSize),
  });

  routes.route({
    method: startRestorationEndpoint.method,
    url: startRestorationEndpoint.path,
    schema: {
      params: startRestorationEndpoint.params,
      body: startRestorationEndpoint.body,
      response: { 200: startRestorationEndpoint.response },
    },
    handler: ({ params, body }) =>
      Promise.resolve(restoration.start(params.id, body.similar)),
  });

  routes.route({
    method: endRestorationEndpoint.method,
    url: endRestorationEndpoint.path,
    schema: {
      params: endRestorationEndpoint.params,
      response: { 200: endRestorationEndpoint.response },
    },
    handler: async ({ params }) => {
      await restoration.end(params.id);
      return { id: params.id };
    },
  });
}
