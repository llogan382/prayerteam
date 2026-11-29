// What the by-token routes share (#43): the token's invite, its refusal
// codes, and the per-address limits that stop anyone scanning for tokens.
import { countRequest, type Database, type EmailInviteLookup, findEmailInvite, type Transaction } from "@prayerteam/db";
import type { ProblemCode } from "@prayerteam/domain";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ProblemError } from "../problems.ts";
import { hashToken } from "./tokens.ts";

const refusals: Record<Exclude<EmailInviteLookup["status"], "pending">, ProblemCode> = {
  expired: "invite_expired",
  accepted: "invite_used",
  cancelled: "invite_cancelled",
  superseded: "invite_superseded",
  not_found: "invite_not_found",
};

export function refusalFor(lookup: Exclude<EmailInviteLookup, { status: "pending" }>): ProblemError {
  return new ProblemError(refusals[lookup.status]);
}

export function lookUpToken(db: Database | Transaction, token: string, now: Date, lock = false) {
  return findEmailInvite(db, hashToken(token), now, { lock });
}

const window = 15 * 60 * 1000;

// Per client address and route: `max` requests in 15 minutes. The token
// in the path must not leak onward, so the reply also sets Referrer-Policy.
export function byTokenGuard(db: Database, options: { enabled: boolean; now: () => Date }) {
  return (route: string, max: number) => async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header("referrer-policy", "no-referrer");
    if (!options.enabled) return;
    const count = await countRequest(db, `email-invite:${route}:${request.ip}`, window, options.now());
    if (count > max) throw new ProblemError("rate_limited", "Too many tries from this address. Try again later.");
  };
}
