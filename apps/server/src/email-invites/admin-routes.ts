// A Church Admin's Email Invites (#43): send, list, resend, cancel. Each
// send or resend enqueues the email job in the same transaction.
import {
  cancelEmailInvite,
  type Database,
  type InvitePosition,
  listEmailInvites,
  resendEmailInvite,
  sendEmailInvite,
  type Transaction,
  type Written,
} from "@prayerteam/db";
import {
  EmailInvitePage,
  type EmailInviteSummary,
  ListQuery,
  NewEmailInvite,
  normaliseEmail,
  type ProblemCode,
} from "@prayerteam/domain";
import type { FastifyPluginCallback } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Clock, Job } from "../jobs/define.ts";
import { found, written } from "../outcome.ts";
import { keysetPagination } from "../pagination.ts";
import { memberViewer } from "../viewer.ts";

export interface EmailInviteDeps {
  db: Database;
  clock: Clock;
  // Sends and resends per sender per day (#43): 50 by default.
  dailyLimit: number;
  sendJob: Job<{ inviteId: string }>;
}

const InviteParams = z.object({ inviteId: z.uuid() });
const SentInvite = z.object({ id: z.uuid() });
const config = { member: true };
const pages = keysetPagination({
  position: z.object({ createdAt: z.string(), id: z.uuid() }),
  keyOf: (item: EmailInviteSummary & { position: InvitePosition }) => item.position,
});

export function emailInviteAdminRoutes({ db, clock, dailyLimit, sendJob }: EmailInviteDeps): FastifyPluginCallback {
  return (plugin, _options, done) => {
    const api = plugin.withTypeProvider<ZodTypeProvider>();
    const now = () => new Date(clock.now());
    // A send or resend, and its email job, in one transaction.
    const writeThenEmail = <Code extends ProblemCode>(
      write: (tx: Transaction) => Promise<Written<{ id: string }, Code>>,
    ) =>
      db.transaction(async (tx) => {
        const outcome = await write(tx);
        if (outcome.ok) await api.jobs.enqueue(sendJob, { inviteId: outcome.value.id }, { tx });
        return written(outcome);
      });

    api.post(
      "/church/email-invites",
      { config, schema: { body: NewEmailInvite, response: { 201: SentInvite } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const email = normaliseEmail(request.body.email);
        const sent = await writeThenEmail((tx) => sendEmailInvite(tx, viewer, email, { now: now(), dailyLimit }));
        return reply.code(201).send(sent);
      },
    );

    api.get(
      "/church/email-invites",
      { config, schema: { querystring: ListQuery, response: { 200: EmailInvitePage } } },
      async (request) => {
        const viewer = memberViewer(request);
        const page = await pages.page(request.query, async (after, limit) =>
          found(await listEmailInvites(db, viewer, now(), after, limit)),
        );
        return { ...page, items: page.items.map(({ position: _position, ...item }) => item) };
      },
    );

    api.post(
      "/church/email-invites/:inviteId/resend",
      { config, schema: { params: InviteParams, response: { 202: SentInvite } } },
      async (request, reply) => {
        const viewer = memberViewer(request);
        const resent = await writeThenEmail((tx) =>
          resendEmailInvite(tx, viewer, request.params.inviteId, { now: now(), dailyLimit }),
        );
        return reply.code(202).send(resent);
      },
    );

    api.delete(
      "/church/email-invites/:inviteId",
      { config, schema: { params: InviteParams, response: { 204: z.null() } } },
      async (request, reply) => {
        written(await cancelEmailInvite(db, memberViewer(request), request.params.inviteId, now()));
        return reply.code(204).send(null);
      },
    );
    done();
  };
}
