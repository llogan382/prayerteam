import {
  type Database,
  liftRejoinBar,
  listChurchMembers,
  listRejoinBars,
  removeFromChurch,
  removeFromTeam,
} from "@prayerteam/db";
import { ChurchMemberList, RejoinBarList } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const MemberParams = z.object({ memberId: z.uuid() });
const TeamMemberParams = MemberParams.extend({ teamId: z.uuid() });
const BarParams = z.object({ barId: z.uuid() });
const config = { member: true };

// A Church Admin's Members (#23): the list, Remove from Church or from one
// Team, and the rejoin bars that removal leaves. Every rule is in the db
// package.
export function churchMemberRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();

    api.get("/church/members", { config, schema: { response: { 200: ChurchMemberList } } }, async (request) => ({
      items: written(await listChurchMembers(db, memberViewer(request))),
    }));

    api.delete(
      "/church/members/:memberId",
      { config, schema: { params: MemberParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await removeFromChurch(db, memberViewer(request), request.params.memberId));
        return reply.code(204).send(null);
      },
    );

    api.delete(
      "/church/members/:memberId/teams/:teamId",
      { config, schema: { params: TeamMemberParams, response: { 204: z.null() } } },
      async (request, reply) => {
        const { memberId, teamId } = request.params;
        written(await removeFromTeam(db, memberViewer(request), memberId, teamId));
        return reply.code(204).send(null);
      },
    );

    api.get("/church/rejoin-bars", { config, schema: { response: { 200: RejoinBarList } } }, async (request) => ({
      items: written(await listRejoinBars(db, memberViewer(request))),
    }));

    api.delete(
      "/church/rejoin-bars/:barId",
      { config, schema: { params: BarParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await liftRejoinBar(db, memberViewer(request), request.params.barId));
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
