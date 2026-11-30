import {
  type Database,
  type FeedPosition,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  setFollowing,
  unreadNotificationCount,
} from "@prayerteam/db";
import { ListQuery, type Notification, NotificationPage, PrayerRequest, UnreadCount } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { found, written } from "../outcome.ts";
import { keysetPagination } from "../pagination.ts";
import { memberViewer } from "../viewer.ts";

const IdParams = z.object({ id: z.uuid() });

// Keyset: the last entry's created-at (Postgres's text) and id. Newest first.
const listPagination = keysetPagination({
  position: z.object({ createdAt: z.string().min(1), id: z.uuid() }),
  keyOf: (entry: { item: Notification; position: FeedPosition }) => entry.position,
});

// The notification list and Following (#22). The rules are in the
// viewer-scoped queries (ADR 0004).
export function notificationRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const config = { member: true };

    api.get(
      "/notifications",
      { config, schema: { querystring: ListQuery, response: { 200: NotificationPage } } },
      async (request) => {
        const viewer = memberViewer(request);
        const page = await listPagination.page(request.query, (after, limit) =>
          listNotifications(db, viewer, { after, limit }),
        );
        return { items: page.items.map((entry) => entry.item), nextCursor: page.nextCursor };
      },
    );

    api.get("/notifications/unread-count", { config, schema: { response: { 200: UnreadCount } } }, async (request) => ({
      count: await unreadNotificationCount(db, memberViewer(request)),
    }));

    api.put(
      "/notifications/:id/read",
      { config, schema: { params: IdParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await markNotificationRead(db, memberViewer(request), request.params.id));
        return reply.code(204).send(null);
      },
    );

    api.put("/notifications/read", { config, schema: { response: { 204: z.null() } } }, async (request, reply) => {
      await markAllNotificationsRead(db, memberViewer(request));
      return reply.code(204).send(null);
    });

    // Follow by hand, or unfollow, which automatic follows then respect.
    for (const [method, isFollowing] of [
      ["put", true],
      ["delete", false],
    ] as const) {
      api[method](
        "/prayer-requests/:id/following",
        { config, schema: { params: IdParams, response: { 200: PrayerRequest } } },
        async (request) => found(await setFollowing(db, memberViewer(request), request.params.id, isFollowing)),
      );
    }
    done();
  };
}
