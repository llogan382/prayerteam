// Writes on Prayer Requests through the viewer (ADR 0004, #33): each
// puts its conditions in the WHERE clause.
import type { NewPrayerRequest, PrayerRequest } from "@prayerteam/domain";
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { team, teamMembership } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { followAutomatically } from "./following.ts";
import { refused, type Written } from "./outcome.ts";
import { teamIsVisible } from "./prayer-request-rows.ts";
import { getPrayerRequest } from "./prayer-requests.ts";
import { managedBy, teamVisibleTo } from "./visibility.ts";
import { one, present } from "./expect.ts";

// Post Prayer Request: the insert happens only if the viewer is a Member of
// the Team, checked in the same statement.
export async function postPrayerRequest(
  db: Database,
  viewer: MemberViewer,
  teamId: string,
  input: NewPrayerRequest,
): Promise<Written<PrayerRequest, "not_team_member">> {
  const submitter = input.submitter?.kind === "named" ? input.submitter : undefined;
  const inserted = await db
    .insert(prayerRequest)
    .select(
      db
        .select({
          teamId: team.id,
          requesterMemberId: sql`${viewer.member.id}::uuid`.as("requester_member_id"),
          forSubmitter: sql`${input.submitter !== undefined}::boolean`.as("for_submitter"),
          submitterName: sql`${submitter?.name ?? null}::text`.as("submitter_name"),
          submitterEmail: sql`${submitter?.email || null}::text`.as("submitter_email"),
          title: sql`${input.title}`.as("title"),
          details: sql`${input.details || null}::text`.as("details"),
        })
        .from(team)
        .innerJoin(
          teamMembership,
          and(eq(teamMembership.teamId, team.id), eq(teamMembership.memberId, viewer.member.id)),
        )
        .where(and(eq(team.id, teamId), eq(team.churchId, viewer.member.churchId))),
    )
    .returning({ id: prayerRequest.id });
  if (inserted.length === 0) {
    // Zero rows: a Team the viewer can see (a Church Admin's view of
    // another Team) or one they can't.
    return refused((await teamIsVisible(db, viewer, teamId)) ? "not_team_member" : "not_found");
  }
  await followAutomatically(db, viewer.member.id, one(inserted).id);
  const posted = await getPrayerRequest(db, viewer, one(inserted).id);
  return { ok: true, value: present(posted) };
}

// The requester's own actions on their Prayer Request.
export type RequesterChange = "mark_answered" | "unmark_answered" | "archive" | "unarchive";

const changes: Record<RequesterChange, { set: PgUpdateSetSource<typeof prayerRequest>; where?: SQL }> = {
  // Keeps the first time it was marked.
  mark_answered: {
    set: { answeredAt: sql`coalesce(${prayerRequest.answeredAt}, now())` },
    where: isNull(prayerRequest.archivedAt),
  },
  unmark_answered: { set: { answeredAt: null }, where: isNull(prayerRequest.archivedAt) },
  // Starts the retention clock (ADR 0008). answered_at stays, so
  // un-archiving restores the right tab.
  archive: { set: { archivedAt: sql`now()` }, where: isNull(prayerRequest.archivedAt) },
  unarchive: { set: { archivedAt: null } },
};

// Mark / un-mark Answered, Archive / un-archive (#33): only whoever manages
// it (the requester, or a Church Admin for a Former member's request for a
// Submitter, #23), only in a Team they can see, and only while not Archived, apart from
// un-archive. Each is idempotent, except that Archive on an Archived
// request is refused like every other change to it. `newlyAnswered` says
// this call marked it Answered, which tells its followers (#22); a repeat
// doesn't.
export async function changePrayerRequest(
  db: Database,
  viewer: MemberViewer,
  id: string,
  change: RequesterChange,
): Promise<Written<{ request: PrayerRequest; newlyAnswered: boolean }, "prayer_request_archived">> {
  const { set, where } = changes[change];
  const visibleTeams = db.select({ id: team.id }).from(team).where(teamVisibleTo(viewer));
  const updated = await db
    .update(prayerRequest)
    .set(set)
    .where(and(eq(prayerRequest.id, id), managedBy(viewer), inArray(prayerRequest.teamId, visibleTeams), where))
    // Postgres 18's OLD: the row as it was before this statement.
    .returning({ wasAnswered: sql<boolean>`old.answered_at is not null` });
  const current = await getPrayerRequest(db, viewer, id);
  if (updated.length > 0) {
    return {
      ok: true,
      value: { request: present(current), newlyAnswered: change === "mark_answered" && !one(updated).wasAnswered },
    };
  }
  // Zero rows: the viewer's own request that is Archived, or anything else,
  // which is not_found whether it exists or not.
  return refused(current?.canManage && current.state === "archived" ? "prayer_request_archived" : "not_found");
}
