import { and, eq, sql } from "drizzle-orm";
import type { Transaction } from "../database.ts";
import { member } from "../schema/church.ts";
import { emailInvite, emailInviteSend } from "../schema/email-invite.ts";
import type { MemberViewer } from "../viewer.ts";
import { overDailyLimit, type SendLimits } from "./email-invite-rows.ts";
import { asChurchAdmin } from "./visibility.ts";
import { refused, type Written } from "./outcome.ts";

// Resend: a pending invite in the viewer's Church, expired ones included.
// The job mints a fresh token, which retires the old link.
export async function resendEmailInvite(
  tx: Transaction,
  viewer: MemberViewer,
  inviteId: string,
  limits: SendLimits,
): Promise<Written<{ id: string }, "invite_limit_reached">> {
  const { now } = limits;
  if (!viewer.member.isChurchAdmin) return refused("not_found");
  if (await overDailyLimit(tx, viewer, limits)) return refused("invite_limit_reached");
  const inserted = await tx
    .insert(emailInviteSend)
    .select(
      tx
        .select({
          inviteId: emailInvite.id,
          senderMemberId: member.id,
          requestedAt: sql`${now}::timestamptz`.as("requested_at"),
        })
        .from(emailInvite)
        .innerJoin(member, asChurchAdmin(viewer))
        .where(
          and(
            eq(emailInvite.id, inviteId),
            eq(emailInvite.churchId, member.churchId),
            eq(emailInvite.status, "pending"),
          ),
        ),
    )
    .returning({ id: emailInviteSend.inviteId });
  return inserted.length > 0 ? { ok: true, value: { id: inviteId } } : refused("not_found");
}
