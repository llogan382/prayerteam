// A Member's exit from their Church (#23, ADR 0006, ADR 0010), in one
// transaction so nobody is ever half-departed. The Member's row stays as
// the former-member identity: it loses its Account, Teams and the Church
// Admin role, so everything they wrote reads as Former member, and Blocks
// on them still hide it.
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database, Transaction } from "../database.ts";
import { block } from "../schema/block.ts";
import { member, teamMembership } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { emailInvite } from "../schema/email-invite.ts";
import { following } from "../schema/following.ts";
import { notification, pushToken } from "../schema/notification.ts";
import { prayedMark } from "../schema/prayed-mark.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { one } from "./expect.ts";

// Every step at the transaction's own now(), so each Archived request's
// time is the departure time (ADR 0008's clock starts there).
export async function departChurch(tx: Transaction, memberId: string) {
  // The Account's devices stop hearing from this Church (#22). A token
  // comes back when the app next starts signed in to a Church.
  await tx
    .delete(pushToken)
    .where(
      inArray(pushToken.accountId, tx.select({ id: member.accountId }).from(member).where(eq(member.id, memberId))),
    );
  await tx.delete(following).where(eq(following.memberId, memberId));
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
  await tx
    .update(member)
    .set({ accountId: null, isChurchAdmin: false, departedAt: sql`now()` })
    .where(eq(member.id, memberId));
}

// Removal from one Team (#23, ADR 0010): a fresh departed row in the same
// Church takes over what they wrote in that Team, so it reads as Former
// member there while their other Teams keep their name. Blocks on them are
// copied onto it, so they keep hiding that content too.
export async function departTeam(tx: Transaction, target: { id: string; churchId: string }, teamId: string) {
  const former = one(
    await tx
      .insert(member)
      .values({ churchId: target.churchId, departedAt: sql`now()` })
      .returning({ id: member.id }),
  );
  const formerId = former.id;
  const onTeamRequest = (column: AnyPgColumn) =>
    inArray(column, tx.select({ id: prayerRequest.id }).from(prayerRequest).where(eq(prayerRequest.teamId, teamId)));
  const theirs = and(eq(prayerRequest.requesterMemberId, target.id), eq(prayerRequest.teamId, teamId));
  await tx
    .update(prayerRequest)
    .set({ archivedAt: sql`now()` })
    .where(and(theirs, eq(prayerRequest.forSubmitter, false)));
  await tx.update(prayerRequest).set({ requesterMemberId: formerId }).where(theirs);
  await tx
    .update(prayerRequestUpdate)
    .set({ authorMemberId: formerId })
    .where(and(eq(prayerRequestUpdate.authorMemberId, target.id), onTeamRequest(prayerRequestUpdate.prayerRequestId)));
  await tx
    .update(comment)
    .set({ authorMemberId: formerId })
    .where(and(eq(comment.authorMemberId, target.id), onTeamRequest(comment.prayerRequestId)));
  await tx
    .update(prayedMark)
    .set({ memberId: null })
    .where(and(eq(prayedMark.memberId, target.id), onTeamRequest(prayedMark.prayerRequestId)));
  await tx.delete(following).where(and(eq(following.memberId, target.id), onTeamRequest(following.prayerRequestId)));
  // Others' notification-list entries about that Team name Former member too (#22).
  await tx
    .update(notification)
    .set({ actorMemberId: formerId })
    .where(and(eq(notification.actorMemberId, target.id), onTeamRequest(notification.prayerRequestId)));
  await tx
    .update(notification)
    .set({
      prayedMemberIds: sql`array_replace(${notification.prayedMemberIds}, ${target.id}::uuid, ${formerId}::uuid)`,
    })
    .where(
      and(sql`${target.id}::uuid = any(${notification.prayedMemberIds})`, onTeamRequest(notification.prayerRequestId)),
    );
  await tx.insert(block).select(
    tx
      .select({
        blockerMemberId: block.blockerMemberId,
        blockedMemberId: sql`${formerId}::uuid`.as("blocked_member_id"),
      })
      .from(block)
      .where(eq(block.blockedMemberId, target.id)),
  );
  await tx.delete(teamMembership).where(and(eq(teamMembership.memberId, target.id), eq(teamMembership.teamId, teamId)));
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
