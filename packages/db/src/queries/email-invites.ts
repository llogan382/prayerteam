// A Church Admin's Email Invites (#43, ADR 0004): Send (Resend and Cancel are
// next door),
// each conditioned in its WHERE clause on the viewer being a Church Admin
// of the invite's Church. Each runs in the caller's transaction, which
// also enqueues the email job.
import { emailInviteLifetimeDays } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import type { Transaction } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { emailInvite, emailInviteSend } from "../schema/email-invite.ts";
import type { MemberViewer } from "../viewer.ts";
import { asChurchAdmin, day, overDailyLimit, type SendLimits } from "./email-invite-rows.ts";
import { refused, type Written } from "./outcome.ts";

export type SendRefusal = "already_a_member" | "invite_already_pending" | "invite_limit_reached";

// Send: refused only for a Member of this Church, an address already
// invited, or the daily limit, so the answer says nothing about Accounts or
// other Churches. Rejoin-barred addresses are refused here too (#23).
export async function sendEmailInvite(
  tx: Transaction,
  viewer: MemberViewer,
  email: string,
  limits: SendLimits,
): Promise<Written<{ id: string }, SendRefusal>> {
  const { now } = limits;
  if (!viewer.member.isChurchAdmin) return refused("not_found");
  const [existing] = await tx
    .select({ id: member.id })
    .from(member)
    .innerJoin(account, eq(account.id, member.accountId))
    .where(and(eq(member.churchId, viewer.member.churchId), eq(account.email, email)));
  if (existing) return refused("already_a_member");
  if (await overDailyLimit(tx, viewer, limits)) return refused("invite_limit_reached");

  const expiresAt = new Date(now.getTime() + emailInviteLifetimeDays * day);
  const inserted = await tx
    .insert(emailInvite)
    .select(
      tx
        .select({
          churchId: member.churchId,
          email: sql`${email}::text`.as("email"),
          senderMemberId: member.id,
          sentAt: sql`${now}::timestamptz`.as("sent_at"),
          expiresAt: sql`${expiresAt}::timestamptz`.as("expires_at"),
        })
        .from(member)
        .where(asChurchAdmin(viewer)),
    )
    .onConflictDoNothing()
    .returning({ id: emailInvite.id });
  // Zero rows: the one-pending index fired, or no longer a Church Admin.
  if (inserted.length === 0) {
    const [pending] = await tx
      .select({ id: emailInvite.id })
      .from(emailInvite)
      .innerJoin(member, asChurchAdmin(viewer))
      .where(and(eq(emailInvite.churchId, member.churchId), eq(emailInvite.email, email), eq(emailInvite.status, "pending")));
    return refused(pending ? "invite_already_pending" : "not_found");
  }
  const id = inserted[0]!.id;
  await tx.insert(emailInviteSend).values({ inviteId: id, senderMemberId: viewer.member.id, requestedAt: now });
  return { ok: true, value: { id } };
}
