import { pushKeyEndpoint, timerNotificationsEndpoint } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { NotificationService } from "../notifications/notification-service";
import type { ZodTypeProvider } from "../plugins/validation";

/** Plans the notifications for the timers of a device. Only for authorized devices. */
export function timerNotificationRoutes(
  app: FastifyInstance,
  notifications: NotificationService,
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: pushKeyEndpoint.method,
    url: pushKeyEndpoint.path,
    schema: { response: { 200: pushKeyEndpoint.response } },
    handler: async () => ({ publicKey: await notifications.publicKey() }),
  });

  routes.route({
    method: timerNotificationsEndpoint.method,
    url: timerNotificationsEndpoint.path,
    schema: {
      body: timerNotificationsEndpoint.body,
      response: { 200: timerNotificationsEndpoint.response },
    },
    handler: async ({ body, headers, deviceId }) => {
      await notifications.plan(
        deviceId!,
        body.subscription,
        body.timers.map(({ recipeId, ...timer }) => ({
          ...timer,
          // The guard has compared this header with the addresses of the web app.
          url: `${headers.origin}/przepisy/${recipeId}`,
        })),
      );
      return {};
    },
  });
}
