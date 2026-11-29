import { type Database, deleteUpdate, postUpdate } from "@prayerteam/db";
import { NewUpdate, ThreadEntry } from "@prayerteam/domain";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const Params = z.object({ id: z.uuid() });

// The requester's Updates on their own Prayer Request (#57). They're read
// with the thread (comments.ts). The rules are in the viewer-scoped queries
// (ADR 0004).
export function updateRoutes(db: Database): FastifyPluginAsync {
  return async (plugin) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const config = { member: true };

    api.post(
      "/prayer-requests/:id/updates",
      { config, schema: { params: Params, body: NewUpdate, response: { 201: ThreadEntry } } },
      async (request, reply) => {
        const entry = written(await postUpdate(db, memberViewer(request), request.params.id, request.body.body));
        return reply.code(201).send(entry);
      },
    );

    api.delete("/updates/:id", { config, schema: { params: Params, response: { 204: z.null() } } }, async (request, reply) => {
      written(await deleteUpdate(db, memberViewer(request), request.params.id));
      return reply.code(204).send(null);
    });
  };
}
