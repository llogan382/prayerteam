// The invited person's side of an Email Invite (#43): the public view, and
// accepting as someone new or with the signed-in Account. Every accept
// rule is in acceptEmailInvite (packages/db); a refusal rolls back the
// whole transaction, a new Account included.
import { acceptEmailInvite, type Accepter, inviteRefusals } from "@prayerteam/db/public";
import type { Transaction } from "@prayerteam/db";
import { AcceptedEmailInvite, AcceptNewEmailInvite, EmailInviteView, termsVersion } from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { AccountEmailTakenError } from "../auth/accounts.ts";
import { written } from "../outcome.ts";
import { ProblemError } from "../problems.ts";
import type { EmailInviteDeps } from "./admin-routes.ts";
import { byTokenGuard, findInviteByToken } from "./lookup.ts";
import { hashToken } from "./tokens.ts";

const TokenParams = z.object({ token: z.string().min(1).max(200) });
const url = "/email-invites/by-token/:token";

// The pre-post filter (#20) checks display names here once it exists; it
// lets everything through until then.
const passesPrePostFilter = (_text: string) => true;

export function emailInvitePublicRoutes({
  db,
  clock,
  rateLimit,
}: EmailInviteDeps & { rateLimit: boolean }): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const now = () => new Date(clock.now());
    const guard = byTokenGuard(db, { enabled: rateLimit, now });
    // One transaction; `accepter` gets it, so a new Account is created in it.
    // A new Member's joining is news for the Church Admins (#22).
    const accept = (token: string, accepter: (tx: Transaction) => Accepter) =>
      db.transaction(async (tx) => {
        const accepted = written(await acceptEmailInvite(tx, hashToken(token), now(), accepter(tx)));
        if (accepted.newMemberId) await api.notify(tx, { kind: "member_joined", actorMemberId: accepted.newMemberId });
        return accepted;
      });

    api.get(
      url,
      {
        config: { public: true },
        preHandler: guard("view", 30),
        schema: { params: TokenParams, response: { 200: EmailInviteView } },
      },
      async (request) => {
        const lookup = await findInviteByToken(db, request.params.token, now());
        if (lookup.status !== "pending") throw new ProblemError(inviteRefusals[lookup.status]);
        const { churchName, inviterName, email, carriesChurchAdmin, accountExists } = lookup.invite;
        return {
          church: { name: churchName },
          inviterName: inviterName ?? "Prayer Team",
          email,
          carriesChurchAdmin,
          accountExists,
        };
      },
    );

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
        const accepted = await accept(request.params.token, (tx) => ({
          createAccount: (email) =>
            api.accounts
              .create(
                { email, password, displayName },
                { tx, emailProven: true, terms: { version: termsVersion, acceptedAt: now() } },
              )
              .catch((error: unknown) => {
                if (error instanceof AccountEmailTakenError) return "taken" as const;
                throw error;
              }),
        }));
        await api.accounts.signIn(request, reply, { email: accepted.email, password });
        return reply.code(201).send({ church: accepted.church, defaultTeamId: accepted.defaultTeamId });
      },
    );

    api.post(
      `${url}/accept`,
      { preHandler: guard("accept", 10), schema: { params: TokenParams, response: { 200: AcceptedEmailInvite } } },
      async (request) => {
        const { church, defaultTeamId } = await accept(request.params.token, () => ({
          account: request.viewer.account,
        }));
        return { church, defaultTeamId };
      },
    );
    done();
  };
}
