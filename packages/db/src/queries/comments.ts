// Writing Comments through the viewer (ADR 0004, #57): each write's
// conditions are in its own statement, and a follow-up viewer-scoped read
// picks the refusal.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { followAutomatically } from "./following.ts";
import { refused, type Written } from "./outcome.ts";
import { threadRequests, toEntry, visibleComments } from "./thread-rows.ts";
import { writableByTeamMember } from "./visibility.ts";
import { one } from "./expect.ts";

// Comment: the insert runs only if a Member of the Team may write on the
// request, checked in the same statement.
export async function postComment(
  db: Database,
  viewer: MemberViewer,
  prayerRequestId: string,
  body: string,
): Promise<Written<ThreadEntry, "not_team_member" | "prayer_request_archived">> {
  const inserted = await db
    .insert(comment)
    .select(
      db
        .select({
          prayerRequestId: prayerRequest.id,
          authorMemberId: sql`${viewer.member.id}::uuid`.as("author_member_id"),
          body: sql`${body}`.as("body"),
        })
        .from(prayerRequest)
        .innerJoin(team, eq(team.id, prayerRequest.teamId))
        .where(writableByTeamMember(viewer, prayerRequestId)),
    )
    .returning({ id: comment.id });
  if (inserted.length > 0) {
    await followAutomatically(db, viewer.member.id, prayerRequestId);
    const row = one(await visibleComments(db, viewer, eq(comment.id, one(inserted).id)));
    return { ok: true, value: toEntry(viewer, row) };
  }
  // Zero rows: the follow-up read, itself viewer-scoped, picks the reason.
  const [request] = await threadRequests(db, viewer, eq(prayerRequest.id, prayerRequestId));
  if (!request) return refused("not_found");
  return refused(request.archivedAt ? "prayer_request_archived" : "not_team_member");
}

// Delete Comment: only its author, on a request they can still see that
// isn't Archived. Anyone else's, or a missing one, is not_found.
export async function deleteComment(
  db: Database,
  viewer: MemberViewer,
  id: string,
): Promise<Written<null, "prayer_request_archived">> {
  const own = and(eq(comment.id, id), eq(comment.authorMemberId, viewer.member.id));
  const writable = threadRequests(db, viewer, isNull(prayerRequest.archivedAt)).as("writable");
  const deleted = await db
    .delete(comment)
    .where(and(own, inArray(comment.prayerRequestId, db.select({ id: writable.id }).from(writable))))
    .returning({ id: comment.id });
  if (deleted.length > 0) return { ok: true, value: null };
  const [request] = await threadRequests(
    db,
    viewer,
    inArray(prayerRequest.id, db.select({ id: comment.prayerRequestId }).from(comment).where(own)),
  );
  return refused(request?.archivedAt ? "prayer_request_archived" : "not_found");
}
