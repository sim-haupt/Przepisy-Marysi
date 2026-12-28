import type { Database } from "@przepisy/database";
import { backupEndpoint, backupFile } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { summarizeBackup, writeBackup } from "../backup/write-backup";
import type { PhotoService } from "../photos/photo-service";
import type { ZodTypeProvider } from "../plugins/validation";

/** Downloading a copy of the whole cookbook. Only for authorized devices. */
export function backupRoutes(
  app: FastifyInstance,
  source: { client: Database["client"]; photos: PhotoService },
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: backupEndpoint.method,
    url: backupEndpoint.path,
    schema: { response: { 200: backupEndpoint.response } },
    handler: () => summarizeBackup(source),
  });

  routes.route({
    method: "GET",
    url: backupFile.path,
    // Otherwise, HEAD would read every photograph and throw it away.
    exposeHeadRoute: false,
    handler: async (request, reply) => {
      const { fileName, byteSize, stream } = await writeBackup(source, (storageKey) =>
        request.log.error({ storageKey }, "a stored photograph is damaged"),
      );
      return reply
        .header("content-type", "application/zip")
        .header("content-disposition", `attachment; filename="${fileName}"`)
        .header("content-length", byteSize)
        .send(stream);
    },
  });
}
