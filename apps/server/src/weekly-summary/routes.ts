import { type Database, weeklySummary } from "@prayerteam/db";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Clock } from "../jobs/define.ts";
import { written } from "../outcome.ts";
import { memberViewer } from "../viewer.ts";
import { formatWeeklySummary, weeklySummaryFilename } from "./format.ts";

const TeamParams = z.object({ teamId: z.uuid() });
const SummaryQuery = z.object({ download: z.literal("1").optional() });
const plainText = "text/plain; charset=utf-8";

// A Team's Weekly Summary (ADR 0009, #52), for Church Admins only: plain
// text, or a .txt attachment with ?download=1.
export function weeklySummaryRoutes(db: Database, clock: Clock): FastifyPluginCallback {
  return (plugin, _options, done) => {
    plugin.withTypeProvider<ZodTypeProvider>().get(
      "/teams/:teamId/weekly-summary",
      {
        config: { member: true },
        schema: {
          params: TeamParams,
          querystring: SummaryQuery,
          response: {
            200: {
              description: "The last seven days of the Team's Prayer Requests, as plain text.",
              content: { [plainText]: { schema: z.string() } },
            },
          },
        },
      },
      async (request, reply) => {
        const now = new Date(clock.now());
        const summary = written(await weeklySummary(db, memberViewer(request), request.params.teamId, now));
        if (request.query.download) {
          reply.header("content-disposition", `attachment; filename="${weeklySummaryFilename(summary)}"`);
        }
        return reply.type(plainText).send(formatWeeklySummary(summary));
      },
    );
    done();
  };
}
