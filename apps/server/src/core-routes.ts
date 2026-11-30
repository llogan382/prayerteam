import { type Database, listTeams } from "@prayerteam/db";
import { HealthResponse, MeResponse, MetaResponse, productName } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { MinimumVersionsProvider } from "./version-check.ts";

// Liveness, the app's metadata, and the signed-in Account.
export function coreRoutes(db: Database, minimumVersions: MinimumVersionsProvider): FastifyPluginCallback {
  return (plain, _options, done) => {
    const api = plain.withTypeProvider<ZodTypeProvider>();

    // Liveness only: no database, and no app version check
    // (unversionedRoutes in version-check.ts).
    api.get("/health", { config: { public: true }, schema: { response: { 200: HealthResponse } } }, () => ({
      status: "ok" as const,
    }));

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
