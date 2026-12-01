import { type Database, getChurchSettings, retentionPreview, setChurchSettings } from "@prayerteam/db";
import { ChurchSettings, ChurchSettingsChange, RetentionPreview, RetentionPreviewQuery } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Clock } from "../jobs/define.ts";
import { written } from "../outcome.ts";
import { ProblemError } from "../problems.ts";
import { memberViewer } from "../viewer.ts";

const config = { member: true };

// A Church Admin's Church settings (#35): the retention period of Archived
// Prayer Requests (ADR 0008), with a preview of what a change would delete
// within a day. Every rule is in the db package.
export function churchSettingsRoutes(db: Database, clock: Clock): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const now = () => new Date(clock.now());

    api.get("/church/settings", { config, schema: { response: { 200: ChurchSettings } } }, async (request) =>
      written(await getChurchSettings(db, memberViewer(request))),
    );

    api.get(
      "/church/retention-preview",
      { config, schema: { querystring: RetentionPreviewQuery, response: { 200: RetentionPreview } } },
      async (request) => ({
        deletionCount: written(await retentionPreview(db, memberViewer(request), request.query.period, now())),
      }),
    );

    api.put(
      "/church/settings",
      { config, schema: { body: ChurchSettingsChange, response: { 200: ChurchSettings } } },
      async (request) => {
        const outcome = await setChurchSettings(db, memberViewer(request), request.body, now());
        if (!outcome.ok && outcome.code === "retention_change_needs_confirmation") {
          throw new ProblemError(outcome.code, { deletionCount: outcome.deletionCount });
        }
        return written(outcome);
      },
    );
    done();
  };
}
