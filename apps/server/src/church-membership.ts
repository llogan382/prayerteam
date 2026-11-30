import { type Database, leaveChurch } from "@prayerteam/db";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { memberViewer } from "./viewer.ts";

// The viewer's own membership of their Church (#23). The exit's steps are
// in the db package (ADR 0006, ADR 0010).
export function churchMembershipRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    // Leave my Church: the Account stays signed in, with no Church.
    plugin
      .withTypeProvider<ZodTypeProvider>()
      .delete(
        "/church/membership",
        { config: { member: true }, schema: { response: { 204: z.null() } } },
        async (request, reply) => {
          await leaveChurch(db, memberViewer(request));
          return reply.code(204).send(null);
        },
      );
    done();
  };
}
