import { type Database, deleteUpdate, postUpdate } from "@prayerteam/db";
import { NewUpdate, ThreadEntry } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { writeAndNotify } from "./notifications/write.ts";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const Params = z.object({ id: z.uuid() });

// The requester's Updates on their own Prayer Request (#57). They're read
// with the thread (comments.ts). The rules are in the viewer-scoped queries
// (ADR 0004).
export function updateRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const config = { member: true };

    api.post(
      "/prayer-requests/:id/updates",
      { config, schema: { params: Params, body: NewUpdate, response: { 201: ThreadEntry } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const prayerRequestId = request.params.id;
        const outcome = await writeAndNotify(
          db,
          api.notify,
          (tx) => postUpdate(tx, viewer, prayerRequestId, request.body.body),
          (entry) => ({ kind: "update", actorMemberId: viewer.member.id, prayerRequestId, updateId: entry.id }),
        );
        return reply.code(201).send(written(outcome));
      },
    );

    api.delete(
      "/updates/:id",
      { config, schema: { params: Params, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await deleteUpdate(db, memberViewer(request), request.params.id));
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
