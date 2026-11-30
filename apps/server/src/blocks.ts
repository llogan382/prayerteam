import { blockMember, type Database, listBlocks, unblockMember } from "@prayerteam/db";
import { BlockList } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { written } from "./outcome.ts";
import { memberViewer } from "./viewer.ts";

const BlockParams = z.object({ memberId: z.uuid() });
const config = { member: true };

// Blocks (#33): the viewer's own, in their Church only.
export function blockRoutes(db: Database): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();

    api.get("/blocks", { config, schema: { response: { 200: BlockList } } }, async (request) => ({
      items: await listBlocks(db, memberViewer(request)),
    }));

    api.put(
      "/blocks/:memberId",
      { config, schema: { params: BlockParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await blockMember(db, memberViewer(request), request.params.memberId));
        return reply.code(204).send(null);
      },
    );

    api.delete(
      "/blocks/:memberId",
      { config, schema: { params: BlockParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await unblockMember(db, memberViewer(request), request.params.memberId));
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
