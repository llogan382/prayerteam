import { type Database, deleteAccount } from "@prayerteam/db";
import { countRequest } from "@prayerteam/db/public";
import { AccountDeletion } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Clock } from "./jobs/define.ts";
import { ProblemError } from "./problems.ts";

const window = 15 * 60 * 1000;
const triesPerWindow = 10;

// Delete my Account (#23), for any Account, with or without a Church: the
// app's settings and the public web page both call it. It takes effect at
// once, with no grace period; the steps are in the db package.
export function accountDeletionRoutes(db: Database, clock: Clock, rateLimit: boolean): FastifyPluginCallback {
  return (plugin, _options, done) => {
    plugin
      .withTypeProvider<ZodTypeProvider>()
      .post(
        "/me/deletion",
        { schema: { body: AccountDeletion, response: { 204: z.null() } } },
        async (request, reply) => {
          const { account } = request.viewer;
          // Per Account, so someone holding an unlocked phone can't guess the
          // password.
          if (
            rateLimit &&
            (await countRequest(db, `account-deletion:${account.id}`, window, new Date(clock.now()))) > triesPerWindow
          ) {
            throw new ProblemError("rate_limited", "Too many tries. Try again later.");
          }
          if (!(await plugin.accounts.verifyPassword(account.id, request.body.password))) {
            throw new ProblemError("incorrect_password", "That password is incorrect.");
          }
          await deleteAccount(db, request.viewer, { deleteContent: request.body.deleteContent });
          return reply.code(204).send(null);
        },
      );
    done();
  };
}
