// Email Invites seen by their token holder (#43). The token is the
// credential: whoever holds it owns the invited address, so these take a
// token hash, not a viewer, and reveal only that one invite.
import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../database.ts";
import { account } from "../schema/auth.ts";
import { church } from "../schema/church.ts";
import { inviterName } from "./email-invite-rows.ts";
import { emailInvite, emailInviteSupersededToken } from "../schema/email-invite.ts";

export interface UsableEmailInvite {
  id: string;
  churchId: string;
  churchName: string;
  email: string;
  carriesChurchAdmin: boolean;
  inviterName: string | null;
  accountExists: boolean;
}

export type EmailInviteLookup =
  | { status: "pending"; invite: UsableEmailInvite }
  | { status: "accepted"; acceptedAccountId: string | null; churchId: string; churchName: string }
  | { status: "expired" | "cancelled" | "superseded" | "not_found" };

// The invite a token opens, as of `now`. With `lock`, the row is held for
// the caller's transaction, so two accepts can't both use it.
export async function findEmailInvite(
  db: Database | Transaction,
  tokenHash: string,
  now: Date,
  options: { lock?: boolean } = {},
): Promise<EmailInviteLookup> {
  const query = db
    .select({
      id: emailInvite.id,
      churchId: emailInvite.churchId,
      churchName: church.name,
      email: emailInvite.email,
      carriesChurchAdmin: emailInvite.carriesChurchAdmin,
      inviterName,
      status: emailInvite.status,
      expiresAt: emailInvite.expiresAt,
      acceptedAccountId: emailInvite.acceptedAccountId,
      accountExists: sql<boolean>`exists (select 1 from ${account} a where a.email = ${emailInvite.email})`,
    })
    .from(emailInvite)
    .innerJoin(church, eq(church.id, emailInvite.churchId))
    .where(eq(emailInvite.tokenHash, tokenHash));
  const [row] = options.lock ? await query.for("update", { of: emailInvite }) : await query;
  if (!row) return supersededOrMissing(db, tokenHash);
  if (row.status === "accepted") {
    return {
      status: "accepted",
      acceptedAccountId: row.acceptedAccountId,
      churchId: row.churchId,
      churchName: row.churchName,
    };
  }
  if (row.status === "cancelled") return { status: "cancelled" };
  if (row.expiresAt <= now) return { status: "expired" };
  const { status: _status, expiresAt: _expiresAt, acceptedAccountId: _accepted, ...invite } = row;
  return { status: "pending", invite };
}

// A token a resend replaced: "a newer invite was sent" while the invite is
// pending; once it is used or cancelled, the old link says that instead.
async function supersededOrMissing(db: Database | Transaction, tokenHash: string): Promise<EmailInviteLookup> {
  const [old] = await db
    .select({
      status: emailInvite.status,
      acceptedAccountId: emailInvite.acceptedAccountId,
      churchId: church.id,
      churchName: church.name,
    })
    .from(emailInviteSupersededToken)
    .innerJoin(emailInvite, eq(emailInvite.id, emailInviteSupersededToken.inviteId))
    .innerJoin(church, eq(church.id, emailInvite.churchId))
    .where(eq(emailInviteSupersededToken.tokenHash, tokenHash));
  if (!old) return { status: "not_found" };
  if (old.status === "accepted") return { ...old, status: "accepted" };
  return { status: old.status === "cancelled" ? "cancelled" : "superseded" };
}

// Marks a pending invite used by `accountId`.
export async function markEmailInviteAccepted(
  tx: Transaction,
  inviteId: string,
  accountId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(emailInvite)
    .set({ status: "accepted", acceptedAt: now, acceptedAccountId: accountId })
    .where(and(eq(emailInvite.id, inviteId), eq(emailInvite.status, "pending")));
}
