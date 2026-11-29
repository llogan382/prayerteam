import { type Database, leavePrayedMark } from "@prayerteam/db";
import { PrayerRequestPrayers } from "@prayerteam/domain";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const PrayerRequestParams = z.object({ id: z.uuid() });

// Prayed Marks (#57): a POST is another prayer, never idempotent, and
// answers with the request's new prayers summary.
export function prayedMarkRoutes(db: Database): FastifyPluginAsync {
  return async (plugin) => {
    plugin.withTypeProvider<ZodTypeProvider>().post(
      "/prayer-requests/:id/prayed-marks",
      { config: { member: true }, schema: { params: PrayerRequestParams, response: { 201: PrayerRequestPrayers } } },
      async (request, reply) => {
        const prayers = written(await leavePrayedMark(db, memberViewer(request), request.params.id));
        return reply.code(201).send(prayers);
      },
    );
  };
}
