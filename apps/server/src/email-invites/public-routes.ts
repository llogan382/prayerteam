// The invited person's side of an Email Invite (#43): the public view, and
// accepting as someone new or with the signed-in Account. Each accept is
// one transaction that locks the invite, so a double click or a race can't
// make two Members or use an invite twice.
import { joinChurch, markEmailInviteAccepted } from "@prayerteam/db";
import { AcceptedEmailInvite, AcceptNewEmailInvite, EmailInviteView, termsVersion } from "@prayerteam/domain";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { AccountEmailTakenError } from "../auth/accounts.ts";
import { written } from "../outcome.ts";
import { ProblemError } from "../problems.ts";
import type { EmailInviteDeps } from "./admin-routes.ts";
import { byTokenGuard, lookUpToken, refusalFor } from "./lookup.ts";

const TokenParams = z.object({ token: z.string().min(1).max(200) });
const url = "/email-invites/by-token/:token";

// The pre-post filter (#20) checks display names here once it exists; it
// lets everything through until then.
const passesPrePostFilter = (_text: string) => true;

export function emailInvitePublicRoutes({ db, clock, rateLimit }: EmailInviteDeps & { rateLimit: boolean }): FastifyPluginAsync {
  return async (plugin) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const now = () => new Date(clock.now());
    const guard = byTokenGuard(db, { enabled: rateLimit, now });

    api.get(url, { config: { public: true }, preHandler: guard("view", 30), schema: { params: TokenParams, response: { 200: EmailInviteView } } }, async (request) => {
      const lookup = await lookUpToken(db, request.params.token, now());
      if (lookup.status !== "pending") throw refusalFor(lookup);
      const { churchName, inviterName, email, carriesChurchAdmin, accountExists } = lookup.invite;
      return { church: { name: churchName }, inviterName: inviterName ?? "Prayer Team", email, carriesChurchAdmin, accountExists };
    });

    api.post(
      `${url}/accept-new`,
      {
        config: { public: true },
        preHandler: guard("accept", 10),
        schema: { params: TokenParams, body: AcceptNewEmailInvite, response: { 201: AcceptedEmailInvite } },
      },
      async (request, reply) => {
        const { displayName, password, agreeToTerms } = request.body;
        if (!agreeToTerms) throw new ProblemError("terms_not_accepted", "Agree to the terms of use to join.");
        if (!passesPrePostFilter(displayName)) throw new ProblemError("validation_failed");
        const at = now();
        const accepted = await db.transaction(async (tx) => {
          const lookup = await lookUpToken(tx, request.params.token, at, true);
          if (lookup.status !== "pending") throw refusalFor(lookup);
          const { invite } = lookup;
          const account = await api.accounts
            .create({ email: invite.email, password, displayName }, { tx, emailProven: true, terms: { version: termsVersion, acceptedAt: at } })
            .catch((error: unknown) => {
              if (error instanceof AccountEmailTakenError) throw new ProblemError("account_exists_sign_in");
              throw error;
            });
          const joined = written(await joinChurch(tx, { accountId: account.id, churchId: invite.churchId, asChurchAdmin: invite.carriesChurchAdmin }));
          await markEmailInviteAccepted(tx, invite.id, account.id, at);
          return { email: invite.email, church: { id: invite.churchId, name: invite.churchName }, defaultTeamId: joined.defaultTeamId };
        });
        await api.accounts.signIn(request, reply, { email: accepted.email, password });
        return reply.code(201).send({ church: accepted.church, defaultTeamId: accepted.defaultTeamId });
      },
    );

    api.post(
      `${url}/accept`,
      { preHandler: guard("accept", 10), schema: { params: TokenParams, response: { 200: AcceptedEmailInvite } } },
      async (request) => {
        const { account } = request.viewer;
        const at = now();
        return db.transaction(async (tx) => {
          const lookup = await lookUpToken(tx, request.params.token, at, true);
          // Already accepted by this Account: a double click does no harm.
          if (lookup.status === "accepted" && lookup.acceptedAccountId === account.id) {
            const joined = written(await joinChurch(tx, { accountId: account.id, churchId: lookup.churchId, asChurchAdmin: false }));
            return { church: { id: lookup.churchId, name: lookup.churchName }, defaultTeamId: joined.defaultTeamId };
          }
          if (lookup.status !== "pending") throw refusalFor(lookup);
          const { invite } = lookup;
          if (invite.email !== account.email) throw new ProblemError("invite_for_another_account", `This invite is for ${invite.email}.`);
          const joined = written(await joinChurch(tx, { accountId: account.id, churchId: invite.churchId, asChurchAdmin: invite.carriesChurchAdmin }));
          await markEmailInviteAccepted(tx, invite.id, account.id, at);
          return { church: { id: invite.churchId, name: invite.churchName }, defaultTeamId: joined.defaultTeamId };
        });
      },
    );
  };
}
