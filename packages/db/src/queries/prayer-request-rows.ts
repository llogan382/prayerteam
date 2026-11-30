// What the Prayer Request queries share: the visible rows, their mapping
// to the API's PrayerRequest, the tab filters and the Team visibility check.
import type { PrayerRequest, PrayerRequestState, PrayerRequestSubmitter } from "@prayerteam/domain";
import { and, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { isFollowingColumn } from "./following-column.ts";
import { prayerColumns, toPrayers } from "./prayer-columns.ts";
import { threadColumns, toThread } from "./thread-columns.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";
import { allOf } from "./expect.ts";

// Where a feed page starts: just after this request in the keyset order.
// `createdAt` is Postgres's own text for the timestamp, so microseconds
// survive the round trip through a cursor.
export interface FeedPosition {
  createdAt: string;
  id: string;
}

const columns = (viewer: MemberViewer) => ({
  id: prayerRequest.id,
  teamId: prayerRequest.teamId,
  requesterMemberId: prayerRequest.requesterMemberId,
  requesterName: account.name,
  requesterDeparted: sql<boolean>`${account.id} is null`,
  forSubmitter: prayerRequest.forSubmitter,
  submitterName: prayerRequest.submitterName,
  submitterEmail: prayerRequest.submitterEmail,
  title: prayerRequest.title,
  details: prayerRequest.details,
  answeredAt: prayerRequest.answeredAt,
  archivedAt: prayerRequest.archivedAt,
  createdAt: prayerRequest.createdAt,
  position: sql<string>`${prayerRequest.createdAt}::text`,
  ...prayerColumns(viewer),
  ...threadColumns(viewer),
  isFollowing: isFollowingColumn(viewer),
});

function stateOf(row: { answeredAt: Date | null; archivedAt: Date | null }): PrayerRequestState {
  if (row.archivedAt) return "archived";
  return row.answeredAt ? "answered" : "active";
}

type Row = Awaited<ReturnType<typeof visibleRequests>>[number];

// A Submitter's email is for the Requester and Church Admins only (#51).
function submitterOf(row: Row, seesEmail: boolean): PrayerRequestSubmitter | null {
  if (!row.forSubmitter) return null;
  if (row.submitterName === null) return { kind: "anonymous" };
  return {
    kind: "named",
    name: row.submitterName,
    ...(seesEmail && row.submitterEmail !== null && { email: row.submitterEmail }),
  };
}

export function toPrayerRequest(viewer: MemberViewer, row: Row): PrayerRequest {
  const isRequester = row.requesterMemberId === viewer.member.id;
  return {
    id: row.id,
    teamId: row.teamId,
    requester:
      row.requesterMemberId && row.requesterName !== null
        ? { kind: "member", id: row.requesterMemberId, displayName: row.requesterName }
        : { kind: "former_member" },
    submitter: submitterOf(row, isRequester || viewer.member.isChurchAdmin),
    isRequester,
    // As managedBy (visibility.ts): the row is visible, so not Blocked.
    canManage: isRequester || (viewer.member.isChurchAdmin && row.forSubmitter && row.requesterDeparted),
    title: row.title,
    details: row.details,
    state: stateOf(row),
    prayers: toPrayers(row),
    ...toThread(row),
    isFollowing: row.isFollowing,
    createdAt: row.createdAt.toISOString(),
  };
}

export const inTab: Record<PrayerRequestState, SQL> = {
  active: allOf(isNull(prayerRequest.archivedAt), isNull(prayerRequest.answeredAt)),
  answered: allOf(isNull(prayerRequest.archivedAt), isNotNull(prayerRequest.answeredAt)),
  archived: isNotNull(prayerRequest.archivedAt),
};

// The Prayer Requests the viewer may see: in a visible Team, and not
// posted by someone they've Blocked.
export function visibleRequests(db: Database, viewer: MemberViewer, where: SQL | undefined) {
  return db
    .select(columns(viewer))
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .leftJoin(member, eq(member.id, prayerRequest.requesterMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(and(teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId), where));
}

export async function teamIsVisible(db: Database, viewer: MemberViewer, teamId: string): Promise<boolean> {
  const rows = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.id, teamId), teamVisibleTo(viewer)));
  return rows.length > 0;
}
