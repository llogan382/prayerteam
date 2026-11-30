import {
  changePrayerRequest,
  type Database,
  type FeedPosition,
  getPrayerRequest,
  postPrayerRequest,
  prayerRequestCounts,
  type RequesterChange,
  teamFeed,
} from "@prayerteam/db";
import {
  NewPrayerRequest,
  PrayerRequest,
  PrayerRequestCounts,
  PrayerRequestFeedQuery,
  PrayerRequestPage,
} from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { writeAndNotify } from "./notifications/write.ts";
import { found, written } from "./outcome.ts";
import { keysetPagination } from "./pagination.ts";
import { memberViewer } from "./viewer.ts";

const TeamParams = z.object({ teamId: z.uuid() });
const PrayerRequestParams = z.object({ id: z.uuid() });

// Keyset: the last request's created-at (Postgres's text, to the
// microsecond) and id. Newest first.
const feedPagination = keysetPagination({
  position: z.object({ createdAt: z.string().min(1), id: z.uuid() }),
  keyOf: (entry: { item: PrayerRequest; position: FeedPosition }) => entry.position,
});

// Prayer Requests (#33). Every route is for Members; all permission rules
// are in the viewer-scoped queries (ADR 0004).
export function prayerRequestRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const config = { member: true };

    api.get(
      "/teams/:teamId/prayer-requests",
      {
        config,
        schema: { params: TeamParams, querystring: PrayerRequestFeedQuery, response: { 200: PrayerRequestPage } },
      },
      async (request) => {
        const viewer = memberViewer(request);
        const { teamId } = request.params;
        const page = await feedPagination.page(request.query, async (after, limit) =>
          found(await teamFeed(db, viewer, { teamId, tab: request.query.tab, after, limit })),
        );
        return { items: page.items.map((entry) => entry.item), nextCursor: page.nextCursor };
      },
    );

    api.get(
      "/teams/:teamId/prayer-request-counts",
      { config, schema: { params: TeamParams, response: { 200: PrayerRequestCounts } } },
      async (request) => found(await prayerRequestCounts(db, memberViewer(request), request.params.teamId)),
    );

    api.post(
      "/teams/:teamId/prayer-requests",
      { config, schema: { params: TeamParams, body: NewPrayerRequest, response: { 201: PrayerRequest } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const outcome = await writeAndNotify(
          db,
          api.notify,
          (tx) => postPrayerRequest(tx, viewer, request.params.teamId, request.body),
          (posted) => ({ kind: "new_prayer_request", actorMemberId: viewer.member.id, prayerRequestId: posted.id }),
        );
        return reply.code(201).send(written(outcome));
      },
    );

    api.get(
      "/prayer-requests/:id",
      { config, schema: { params: PrayerRequestParams, response: { 200: PrayerRequest } } },
      async (request) => found(await getPrayerRequest(db, memberViewer(request), request.params.id)),
    );

    // The requester's actions, as idempotent PUT / DELETE on sub-resources.
    const actions: [method: "put" | "delete", url: string, change: RequesterChange][] = [
      ["put", "/prayer-requests/:id/answered", "mark_answered"],
      ["delete", "/prayer-requests/:id/answered", "unmark_answered"],
      ["put", "/prayer-requests/:id/archived", "archive"],
      ["delete", "/prayer-requests/:id/archived", "unarchive"],
    ];
    for (const [method, url, change] of actions) {
      api[method](
        url,
        { config, schema: { params: PrayerRequestParams, response: { 200: PrayerRequest } } },
        async (request) => {
          const viewer = memberViewer(request);
          // Only marking it Answered notifies (#22), and only when it wasn't
          // Answered already: a repeat PUT is quiet.
          const outcome = await writeAndNotify(
            db,
            api.notify,
            (tx) => changePrayerRequest(tx, viewer, request.params.id, change),
            ({ newlyAnswered }) =>
              newlyAnswered
                ? { kind: "answered", actorMemberId: viewer.member.id, prayerRequestId: request.params.id }
                : null,
          );
          return written(outcome).request;
        },
      );
    }
    done();
  };
}
