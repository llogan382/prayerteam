import { type Database, leavePrayedMark } from "@prayerteam/db";
import { PrayerRequestPrayers } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { writeAndNotify } from "./notifications/write.ts";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const PrayerRequestParams = z.object({ id: z.uuid() });

// Prayed Marks (#57): a POST is another prayer, never idempotent, and
// answers with the request's new prayers summary.
export function prayedMarkRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    api.post(
      "/prayer-requests/:id/prayed-marks",
      { config: { member: true }, schema: { params: PrayerRequestParams, response: { 201: PrayerRequestPrayers } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const prayerRequestId = request.params.id;
        const outcome = await writeAndNotify(
          db,
          api.notify,
          (tx) => leavePrayedMark(tx, viewer, prayerRequestId),
          () => ({ kind: "prayed", actorMemberId: viewer.member.id, prayerRequestId }),
        );
        return reply.code(201).send(written(outcome));
      },
    );
    done();
  };
}
