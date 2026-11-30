import { type Database, listTeams } from "@prayerteam/db";
import { TeamList } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { memberViewer } from "./viewer.ts";

export function teamRoutes(db: Database): FastifyPluginCallback {
  return (api, _options, done) => {
    api
      .withTypeProvider<ZodTypeProvider>()
      .get("/teams", { config: { member: true }, schema: { response: { 200: TeamList } } }, async (request) => ({
        items: await listTeams(db, memberViewer(request)),
      }));
    done();
  };
}
