import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import type { Database } from "@przepisy/database";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { RestorationService } from "./backup/restoration-service";
import type { DishImageService } from "./dish-images/dish-image-service";
import type { Env } from "./env";
import type { SendAccessEmail } from "./lib/access-email";
import { protectRoutes } from "./plugins/device-access";
import { handleErrors } from "./plugins/error-handler";
import { useZodSchemas } from "./plugins/validation";
import type { NotificationService } from "./notifications/notification-service";
import type { PhotoService } from "./photos/photo-service";
import type { RecognitionService } from "./recognition/recognition-service";
import { accessRequestRoutes } from "./routes/access-requests";
import { backupRoutes } from "./routes/backup";
import { deviceSessionRoutes } from "./routes/device-session";
import { dishImageRoutes } from "./routes/dish-images";
import { healthRoutes } from "./routes/health";
import { labelRoutes } from "./routes/labels";
import { offlineCopyRoutes } from "./routes/offline-copy";
import { photoRoutes } from "./routes/photos";
import { recipeRoutes } from "./routes/recipes";
import { recognitionRoutes } from "./routes/recognitions";
import { restorationRoutes } from "./routes/restoration";
import { timerNotificationRoutes } from "./routes/timer-notifications";
import { trashRoutes } from "./routes/trash";

export interface AppOptions {
  env: Pick<Env, "NODE_ENV" | "WEB_ORIGIN" | "MAX_PHOTO_MEGABYTES">;
  database: Pick<Database, "client" | "ping">;
  photos: PhotoService;
  /** Missing without a key for OpenAI. Everything else works without it. */
  recognition?: RecognitionService | undefined;
  /** Missing without a key for OpenAI, too. */
  dishImages?: DishImageService | undefined;
  /** Missing without the settings for email. Setup links work without it. */
  sendAccessEmail?: SendAccessEmail | undefined;
  /** Missing only in tests of other parts. */
  restoration?: RestorationService | undefined;
  /** Missing only in tests of other parts, too. */
  notifications?: NotificationService | undefined;
  logger: FastifyServerOptions["logger"];
}

/** Builds the API without starting it, so tests can send requests to it directly. */
export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    genReqId: () => randomUUID(),
    // Railway's proxy is the only hop in front of the API that can be trusted. Addresses
    // further away in X-Forwarded-For can be made up by the caller.
    trustProxy: (_address, hop) => hop === 0,
  });

  useZodSchemas(app);
  handleErrors(app);

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    // Vercel's CDN stores what the API marks as cacheable, and everything here is private.
    // A route may choose a "private" value, but never "public" or "s-maxage".
    reply.header("cache-control", "no-store");
  });
  await app.register(helmet, {
    // Browsers see these headers on the address of the web app, whose domain may have
    // subdomains that belong to something else.
    strictTransportSecurity: { includeSubDomains: false },
  });
  // The web app reaches the API through its own address and needs no CORS. Other sites get
  // none, and cookies are never allowed across origins.
  await app.register(cors, {
    origin: options.env.WEB_ORIGIN,
    credentials: false,
    exposedHeaders: ["x-request-id"],
  });
  await app.register(cookie);
  await protectRoutes(app, options);

  healthRoutes(app, options.database);
  deviceSessionRoutes(app, options);
  accessRequestRoutes(app, options);
  recipeRoutes(app, options.database);
  trashRoutes(app, options.database);
  labelRoutes(app, options.database);
  offlineCopyRoutes(app, options.database);
  recognitionRoutes(app, {
    client: options.database.client,
    recognition: options.recognition,
  });
  dishImageRoutes(app, {
    client: options.database.client,
    dishImages: options.dishImages,
  });
  backupRoutes(app, { client: options.database.client, photos: options.photos });
  if (options.notifications) timerNotificationRoutes(app, options.notifications);
  if (options.restoration) await restorationRoutes(app, options.restoration);
  await photoRoutes(app, {
    photos: options.photos,
    maxFileSize: options.env.MAX_PHOTO_MEGABYTES * 1024 * 1024,
  });

  return app;
}
