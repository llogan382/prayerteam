// Prayer Requests through the viewer (ADR 0004, #33). Every function takes
// the viewer first and carries every rule in its SQL: reads filter by the
// Teams the viewer can see and by their Blocks; writes put their conditions
// in the WHERE clause. A request the viewer can't see is indistinguishable
// from one that doesn't exist.
import type { NewPrayerRequest, PrayerRequest, PrayerRequestCounts, PrayerRequestState } from "@prayerteam/domain";
import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, prayerRequest, team, teamMembership } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";

// Where a feed page starts: just after this request in the keyset order.
// `createdAt` is Postgres's own text for the timestamp, so microseconds
// survive the round trip through a cursor.
export interface FeedPosition {
  createdAt: string;
  id: string;
}

const columns = {
  id: prayerRequest.id,
  teamId: prayerRequest.teamId,
  requesterMemberId: prayerRequest.requesterMemberId,
  requesterName: account.name,
  title: prayerRequest.title,
  details: prayerRequest.details,
  answeredAt: prayerRequest.answeredAt,
  archivedAt: prayerRequest.archivedAt,
  createdAt: prayerRequest.createdAt,
  position: sql<string>`${prayerRequest.createdAt}::text`,
};


function stateOf(row: { answeredAt: Date | null; archivedAt: Date | null }): PrayerRequestState {
  if (row.archivedAt) return "archived";
  return row.answeredAt ? "answered" : "active";
}

type Row = Awaited<ReturnType<typeof visibleRequests>>[number];

function toPrayerRequest(viewer: MemberViewer, row: Row): PrayerRequest {
  return {
    id: row.id,
    teamId: row.teamId,
    requester:
      row.requesterMemberId && row.requesterName !== null
        ? { kind: "member", id: row.requesterMemberId, displayName: row.requesterName }
        : { kind: "former_member" },
    isRequester: row.requesterMemberId === viewer.member.id,
    title: row.title,
    details: row.details,
    state: stateOf(row),
    createdAt: row.createdAt.toISOString(),
  };
}

const inTab: Record<PrayerRequestState, SQL> = {
  active: and(isNull(prayerRequest.archivedAt), isNull(prayerRequest.answeredAt))!,
  answered: and(isNull(prayerRequest.archivedAt), isNotNull(prayerRequest.answeredAt))!,
  archived: isNotNull(prayerRequest.archivedAt),
};

// The Prayer Requests the viewer may see: in a visible Team, and not
// posted by someone they've Blocked.
function visibleRequests(db: Database, viewer: MemberViewer, where: SQL | undefined) {
  return db
    .select(columns)
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .leftJoin(member, eq(member.id, prayerRequest.requesterMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(and(teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId), where));
}

async function teamIsVisible(db: Database, viewer: MemberViewer, teamId: string): Promise<boolean> {
  const rows = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.id, teamId), teamVisibleTo(viewer)));
  return rows.length > 0;
}

// Team feed: one tab, newest first, `limit` requests after `after`. Null
// when the viewer can't see the Team.
export async function teamFeed(
  db: Database,
  viewer: MemberViewer,
  input: { teamId: string; tab: PrayerRequestState; after: FeedPosition | undefined; limit: number },
): Promise<{ item: PrayerRequest; position: FeedPosition }[] | null> {
  if (!(await teamIsVisible(db, viewer, input.teamId))) return null;
  const after = input.after
    ? sql`(${prayerRequest.createdAt}, ${prayerRequest.id}) < (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`
    : undefined;
  const rows = await visibleRequests(db, viewer, and(eq(prayerRequest.teamId, input.teamId), inTab[input.tab], after))
    .orderBy(desc(prayerRequest.createdAt), desc(prayerRequest.id))
    .limit(input.limit);
  return rows.map((row) => ({ item: toPrayerRequest(viewer, row), position: { createdAt: row.position, id: row.id } }));
}

// Tab counts, under the feed's filters. Null when the viewer can't see the
// Team.
export async function prayerRequestCounts(
  db: Database,
  viewer: MemberViewer,
  teamId: string,
): Promise<PrayerRequestCounts | null> {
  if (!(await teamIsVisible(db, viewer, teamId))) return null;
  const count = (state: PrayerRequestState) => sql<number>`(count(*) filter (where ${inTab[state]}))::int`;
  const [counts] = await db
    .select({ active: count("active"), answered: count("answered"), archived: count("archived") })
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .where(and(eq(prayerRequest.teamId, teamId), teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId)));
  return counts!;
}

// Get Prayer Request: null when it is missing or the viewer can't see it.
export async function getPrayerRequest(db: Database, viewer: MemberViewer, id: string): Promise<PrayerRequest | null> {
  const [row] = await visibleRequests(db, viewer, eq(prayerRequest.id, id));
  return row ? toPrayerRequest(viewer, row) : null;
}

// Post Prayer Request: the insert happens only if the viewer is a Member of
// the Team, checked in the same statement.
export async function postPrayerRequest(
  db: Database,
  viewer: MemberViewer,
  teamId: string,
  input: NewPrayerRequest,
): Promise<Written<PrayerRequest, "not_team_member">> {
  const inserted = await db
    .insert(prayerRequest)
    .select(
      db
        .select({
          teamId: team.id,
          requesterMemberId: sql`${viewer.member.id}::uuid`.as("requester_member_id"),
          title: sql`${input.title}`.as("title"),
          details: sql`${input.details || null}::text`.as("details"),
        })
        .from(team)
        .innerJoin(teamMembership, and(eq(teamMembership.teamId, team.id), eq(teamMembership.memberId, viewer.member.id)))
        .where(and(eq(team.id, teamId), eq(team.churchId, viewer.member.churchId))),
    )
    .returning({ id: prayerRequest.id });
  if (inserted.length === 0) {
    // Zero rows: a Team the viewer can see (a Church Admin's view of
    // another Team) or one they can't.
    return refused((await teamIsVisible(db, viewer, teamId)) ? "not_team_member" : "not_found");
  }
  const posted = await getPrayerRequest(db, viewer, inserted[0]!.id);
  return { ok: true, value: posted! };
}

// The requester's own actions on their Prayer Request.
export type RequesterChange = "mark_answered" | "unmark_answered" | "archive" | "unarchive";

const changes: Record<RequesterChange, { set: PgUpdateSetSource<typeof prayerRequest>; where?: SQL }> = {
  // Keeps the first time it was marked.
  mark_answered: { set: { answeredAt: sql`coalesce(${prayerRequest.answeredAt}, now())` }, where: isNull(prayerRequest.archivedAt) },
  unmark_answered: { set: { answeredAt: null }, where: isNull(prayerRequest.archivedAt) },
  // Starts the retention clock (ADR 0008). answered_at stays, so
  // un-archiving restores the right tab.
  archive: { set: { archivedAt: sql`now()` }, where: isNull(prayerRequest.archivedAt) },
  unarchive: { set: { archivedAt: null } },
};

// Mark / un-mark Answered, Archive / un-archive (#33): only the requester,
// only in a Team they can see, and only while not Archived, apart from
// un-archive. Each is idempotent, except that Archive on an Archived
// request is refused like every other change to it.
export async function changePrayerRequest(
  db: Database,
  viewer: MemberViewer,
  id: string,
  change: RequesterChange,
): Promise<Written<PrayerRequest, "prayer_request_archived">> {
  const { set, where } = changes[change];
  const visibleTeams = db.select({ id: team.id }).from(team).where(teamVisibleTo(viewer));
  const updated = await db
    .update(prayerRequest)
    .set(set)
    .where(
      and(
        eq(prayerRequest.id, id),
        eq(prayerRequest.requesterMemberId, viewer.member.id),
        inArray(prayerRequest.teamId, visibleTeams),
        where,
      ),
    )
    .returning({ id: prayerRequest.id });
  const current = await getPrayerRequest(db, viewer, id);
  if (updated.length > 0) return { ok: true, value: current! };
  // Zero rows: the viewer's own request that is Archived, or anything else,
  // which is not_found whether it exists or not.
  return refused(current?.isRequester && current.state === "archived" ? "prayer_request_archived" : "not_found");
}
