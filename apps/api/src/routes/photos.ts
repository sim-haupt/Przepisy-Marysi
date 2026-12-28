import {
  photoImage,
  photoOriginal,
  photoUpload,
  renewPhotosEndpoint,
  rotatePhotoEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { AppError } from "../lib/app-error";
import { toPhoto } from "../photos/photo-response";
import type { PhotoService } from "../photos/photo-service";
import { IMAGE_TYPES, type ImageType } from "../photos/signature";
import type { ZodTypeProvider } from "../plugins/validation";

/**
 * An hour on the device, and never in a shared cache. After a device has been revoked, it can
 * see pictures that it has already loaded for this long at most.
 */
const IMAGE_CACHE = "private, max-age=3600";

/** Browsers that do not know HEIC send it without a type of its own. */
const FILE_TYPES = /^(image\/|application\/octet-stream)/;

/** Photographs. All routes are closed to unauthorized devices by default. */
export async function photoRoutes(
  app: FastifyInstance,
  { photos, maxFileSize }: { photos: PhotoService; maxFileSize: number },
) {
  // In a scope of its own, so that no other route accepts files.
  await app.register((scope, _options, done) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "*",
      { parseAs: "buffer", bodyLimit: maxFileSize },
      (_request, body, done) => done(null, body),
    );
    scope.withTypeProvider<ZodTypeProvider>().route({
      method: "POST",
      url: photoUpload.path,
      bodyLimit: maxFileSize,
      schema: { querystring: photoUpload.query, response: { 200: photoUpload.response } },
      handler: async ({ query, body, headers }) => {
        // Only a first check. The content of the file decides.
        const isImage = FILE_TYPES.test(headers["content-type"] ?? "");
        if (!isImage || !Buffer.isBuffer(body)) {
          throw new AppError(
            "PHOTO_UNSUPPORTED",
            "The request does not contain an image",
          );
        }
        return toPhoto(await photos.upload(body, query.role));
      },
    });
    done();
  });

  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: renewPhotosEndpoint.method,
    url: renewPhotosEndpoint.path,
    schema: {
      body: renewPhotosEndpoint.body,
      response: { 200: renewPhotosEndpoint.response },
    },
    handler: async ({ body }) => ({
      photos: (await photos.renew(body.ids)).map(toPhoto),
    }),
  });

  routes.route({
    method: rotatePhotoEndpoint.method,
    url: rotatePhotoEndpoint.path,
    schema: {
      params: rotatePhotoEndpoint.params,
      body: rotatePhotoEndpoint.body,
      response: { 200: rotatePhotoEndpoint.response },
    },
    handler: async ({ params, body }) =>
      toPhoto(await photos.rotate(params.id, body.rotation)),
  });

  routes.route({
    method: "GET",
    url: photoImage.path,
    schema: { params: photoImage.params },
    handler: async ({ params, headers }, reply) => {
      const { variants } = await photos.get(params.id);
      const variant = variants.find(({ id }) => id === params.imageId);
      if (!variant) throw new AppError("NOT_FOUND", "The image does not exist");
      // The address never shows anything else, so its id is the version.
      const etag = `"${variant.id}"`;
      reply.header("cache-control", IMAGE_CACHE).header("etag", etag);
      if (headers["if-none-match"] === etag) return reply.status(304).send();
      return sendFile(reply, variant);
    },
  });

  routes.route({
    method: "GET",
    url: photoOriginal.path,
    schema: { params: photoOriginal.params },
    handler: async ({ params }, reply) => {
      const media = await photos.get(params.id);
      const ending = IMAGE_TYPES[media.mimeType as ImageType];
      const name = media.role === "DISH" ? "zdjecie-potrawy" : "oryginalny-przepis";
      reply.header(
        "content-disposition",
        `attachment; filename="${name}-${media.id.slice(-6)}.${ending}"`,
      );
      return sendFile(reply, media);
    },
  });

  async function sendFile(
    reply: FastifyReply,
    file: { storageKey: string; mimeType: string; byteSize: number },
  ) {
    const { stream } = await photos.open(file.storageKey);
    return reply
      .header("content-type", file.mimeType)
      .header("content-length", file.byteSize)
      .send(stream);
  }
}
