// What the by-token routes share (#43): the token's invite, and the
// per-address limits that stop anyone scanning for tokens.
import type { Database } from "@prayerteam/db";
import { countRequest, findEmailInvite } from "@prayerteam/db/public";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ProblemError } from "../problems.ts";
import { hashToken } from "./tokens.ts";

export function findInviteByToken(db: Database, token: string, now: Date) {
  return findEmailInvite(db, hashToken(token), now);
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
