import { type Database, deleteComment, type FeedPosition, postComment, requestThread } from "@prayerteam/db";
import { ListQuery, NewComment, ThreadEntry, ThreadPage } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { writeAndNotify } from "./notifications/write.ts";
import { found, written } from "./outcome.ts";
import { keysetPagination } from "./pagination.ts";
import { memberViewer } from "./viewer.ts";

const PrayerRequestParams = z.object({ id: z.uuid() });
const CommentParams = z.object({ id: z.uuid() });

// Keyset: the last entry's created-at (Postgres's text) and id. Oldest first.
const threadPagination = keysetPagination({
  position: z.object({ createdAt: z.string().min(1), id: z.uuid() }),
  keyOf: (entry: { item: ThreadEntry; position: FeedPosition }) => entry.position,
});

// A Prayer Request's thread and its Comments (#57). The rules are in the
// viewer-scoped queries (ADR 0004).
export function commentRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const config = { member: true };

    api.get(
      "/prayer-requests/:id/thread",
      { config, schema: { params: PrayerRequestParams, querystring: ListQuery, response: { 200: ThreadPage } } },
      async (request) => {
        const viewer = memberViewer(request);
        const page = await threadPagination.page(request.query, async (after, limit) =>
          found(await requestThread(db, viewer, { prayerRequestId: request.params.id, after, limit })),
        );
        return { items: page.items.map((entry) => entry.item), nextCursor: page.nextCursor };
      },
    );

    api.post(
      "/prayer-requests/:id/comments",
      { config, schema: { params: PrayerRequestParams, body: NewComment, response: { 201: ThreadEntry } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const prayerRequestId = request.params.id;
        const outcome = await writeAndNotify(
          db,
          api.notify,
          (tx) => postComment(tx, viewer, prayerRequestId, request.body.body),
          (entry) => ({ kind: "comment", actorMemberId: viewer.member.id, prayerRequestId, commentId: entry.id }),
        );
        return reply.code(201).send(written(outcome));
      },
    );

    api.delete(
      "/comments/:id",
      { config, schema: { params: CommentParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await deleteComment(db, memberViewer(request), request.params.id));
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
