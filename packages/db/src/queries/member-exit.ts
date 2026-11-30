// A Member's exit from their Church (#23, ADR 0006, ADR 0010), in one
// transaction so nobody is ever half-departed. The Member's row stays as
// the former-member identity: it loses its Account, Teams and the Church
// Admin role, so everything they wrote reads as Former member, and Blocks
// on them still hide it.
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Database, Transaction } from "../database.ts";
import { block } from "../schema/block.ts";
import { member, teamMembership } from "../schema/church.ts";
import { emailInvite } from "../schema/email-invite.ts";
import { prayedMark } from "../schema/prayed-mark.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";

// Every step at the transaction's own now(), so each Archived request's
// time is the departure time (ADR 0008's clock starts there).
export async function departChurch(tx: Transaction, memberId: string) {
  // Archived, including ones that already were: the clock restarts. A
  // request for a Submitter stays active for the Church Admins (ADR 0006).
  await tx
    .update(prayerRequest)
    .set({ archivedAt: sql`now()` })
    .where(and(eq(prayerRequest.requesterMemberId, memberId), eq(prayerRequest.forSubmitter, false)));
  // Counted still, but no longer theirs.
  await tx.update(prayedMark).set({ memberId: null }).where(eq(prayedMark.memberId, memberId));
  // Blocks they placed go; Blocks on them stay, on this row.
  await tx.delete(block).where(eq(block.blockerMemberId, memberId));
  await tx
    .update(emailInvite)
    .set({ status: "cancelled", cancelledAt: sql`now()` })
    .where(and(eq(emailInvite.senderMemberId, memberId), eq(emailInvite.status, "pending")));
  await tx.delete(teamMembership).where(eq(teamMembership.memberId, memberId));
  await tx.update(member).set({ accountId: null, isChurchAdmin: false, departedAt: sql`now()` }).where(eq(member.id, memberId));
}

// Leave my Church: the Account stays, signed in, with no Church, free to
// join one again as a new Member. Sessions aren't touched (#23). The last
// Church Admin may leave too; #36 tells the Platform Admin.
export async function leaveChurch(db: Database, viewer: MemberViewer): Promise<void> {
  await db.transaction(async (tx) => {
    // Locks the row, so a concurrent join or second leave waits.
    const [current] = await tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.id, viewer.member.id), isNotNull(member.accountId)))
      .for("update");
    if (current) await departChurch(tx, current.id);
  });
}
