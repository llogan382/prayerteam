import { type Database, listTeams } from "@prayerteam/db";
import { HealthResponse, MeResponse, MetaResponse, productName, ReadyResponse } from "@prayerteam/domain";
import { sql } from "drizzle-orm";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { JobRunner } from "./jobs/runner.ts";
import { ProblemError } from "./problems.ts";
import type { MinimumVersionsProvider } from "./version-check.ts";

// Liveness, readiness, the app's metadata, and the signed-in Account.
export function coreRoutes(
  db: Database,
  minimumVersions: MinimumVersionsProvider,
  jobs: JobRunner,
): FastifyPluginCallback {
  return (plain, _options, done) => {
    const api = plain.withTypeProvider<ZodTypeProvider>();

    // Liveness only: no database, and no app version check
    // (unversionedRoutes in version-check.ts).
    api.get("/health", { config: { public: true }, schema: { response: { 200: HealthResponse } } }, () => ({
      status: "ok" as const,
    }));

    // Readiness (#34): the database answers and the job runner is running.
    // deploy.sh polls it before switching Caddy to a new slot.
    api.get("/health/ready", { config: { public: true }, schema: { response: { 200: ReadyResponse } } }, async () => {
      const databaseAnswers = await db.execute(sql`select 1`).then(
        () => true,
        () => false,
      );
      if (!databaseAnswers || !jobs.running()) throw new ProblemError("not_ready");
      return { status: "ready" as const };
    });

    api.get("/meta", { config: { public: true }, schema: { response: { 200: MetaResponse } } }, async () => ({
      name: productName,
      minimumVersions: await minimumVersions(),
    }));

    // The signed-in Account (#32) and its Member, if any (#33).
    api.get("/me", { schema: { response: { 200: MeResponse } } }, async (request) => {
      const { account, member } = request.viewer;
      if (!member) return { ...account, member: null };
      return {
        ...account,
        member: {
          id: member.id,
          church: { id: member.churchId, name: member.churchName },
          isChurchAdmin: member.isChurchAdmin,
          teams: await listTeams(db, { account, member }),
        },
      };
    });
    done();
  };
}
