import {
  type Database,
  getNotificationSettings,
  registerPushToken,
  removePushToken,
  setNotificationSettings,
} from "@prayerteam/db";
import { NotificationSettings, PushToken } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Clock } from "../jobs/define.ts";
import { memberViewer } from "../viewer.ts";

const TokenParams = z.object({ token: PushToken });

// The Member's notification settings, and this device's push token (#22).
export function notificationSettingsRoutes(db: Database, clock: Clock): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const url = "/me/notification-settings";

    api.get(url, { config: { member: true }, schema: { response: { 200: NotificationSettings } } }, async (request) =>
      getNotificationSettings(db, memberViewer(request)),
    );

    api.put(
      url,
      { config: { member: true }, schema: { body: NotificationSettings, response: { 200: NotificationSettings } } },
      async (request) => setNotificationSettings(db, memberViewer(request), request.body),
    );

    // The app registers its token after sign-in, and each time it starts
    // signed in, which keeps the token from being pruned. Any signed-in
    // Account may: an Account with no Church just gets no pushes.
    api.put(
      "/me/push-tokens/:token",
      { schema: { params: TokenParams, response: { 204: z.null() } } },
      async (request, reply) => {
        await registerPushToken(db, request.viewer, {
          sessionId: request.sessionId,
          token: request.params.token,
          now: new Date(clock.now()),
        });
        return reply.code(204).send(null);
      },
    );

    api.delete(
      "/me/push-tokens/:token",
      { schema: { params: TokenParams, response: { 204: z.null() } } },
      async (request, reply) => {
        await removePushToken(db, request.viewer, request.params.token);
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
