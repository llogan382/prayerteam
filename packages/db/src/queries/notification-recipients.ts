// Who an event notifies (#22), before the viewer-scoped checks: the event
// table's "who", minus the actor. notification-fanout.ts then keeps only
// those who can see the target and haven't Blocked the actor.
import type { NotificationEvent } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team, teamMembership } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { following } from "../schema/following.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";

async function memberIds(query: Promise<{ id: string | null }[]>): Promise<string[]> {
  return (await query).flatMap((row) => (row.id ? [row.id] : []));
}

function candidates(db: Database, event: NotificationEvent): Promise<string[]> {
  switch (event.kind) {
    // Every Member of the request's Team; Church Admins looking in aren't.
    case "new_prayer_request":
      return memberIds(
        db
          .select({ id: teamMembership.memberId })
          .from(teamMembership)
          .innerJoin(prayerRequest, eq(prayerRequest.teamId, teamMembership.teamId))
          .where(eq(prayerRequest.id, event.prayerRequestId)),
      );
    case "update":
    case "comment":
    case "answered":
      return memberIds(
        db
          .select({ id: following.memberId })
          .from(following)
          .where(and(eq(following.prayerRequestId, event.prayerRequestId), eq(following.isFollowing, true))),
      );
    // Only the requester; other followers aren't told.
    case "prayed":
      return memberIds(
        db
          .select({ id: prayerRequest.requesterMemberId })
          .from(prayerRequest)
          .where(eq(prayerRequest.id, event.prayerRequestId)),
      );
    case "member_joined":
      return memberIds(
        db
          .select({ id: member.id })
          .from(member)
          .where(
            and(
              eq(member.isChurchAdmin, true),
              sql`${member.churchId} = (select church_id from ${member} where id = ${event.actorMemberId}::uuid)`,
            ),
          ),
      );
  }
}

export async function recipientCandidates(db: Database, event: NotificationEvent): Promise<string[]> {
  return (await candidates(db, event)).filter((id) => id !== event.actorMemberId);
}

// What a push may say (#22): the actor's name and the Team's, nothing the
// Member wrote. Null when the event's target has gone since, so there's
// nothing to tell.
export async function eventContext(db: Database, event: NotificationEvent) {
  const [actor] = await db
    .select({ name: account.name })
    .from(member)
    .innerJoin(account, eq(account.id, member.accountId))
    .where(eq(member.id, event.actorMemberId));
  if (event.kind === "member_joined") return actor ? { actorName: actor.name, teamName: null } : null;
  const [request] = await db
    .select({ teamName: team.name })
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .where(eq(prayerRequest.id, event.prayerRequestId));
  if (!request) return null;
  if (
    event.kind === "comment" &&
    !(await exists(db.select({ id: comment.id }).from(comment).where(eq(comment.id, event.commentId))))
  )
    return null;
  if (
    event.kind === "update" &&
    !(await exists(
      db
        .select({ id: prayerRequestUpdate.id })
        .from(prayerRequestUpdate)
        .where(eq(prayerRequestUpdate.id, event.updateId)),
    ))
  ) {
    return null;
  }
  return { actorName: actor?.name ?? null, teamName: request.teamName };
}

async function exists(query: Promise<unknown[]>): Promise<boolean> {
  return (await query).length > 0;
}
