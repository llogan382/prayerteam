// Prayer Requests through the viewer (ADR 0004, #33): the reads here, the
// writes in prayer-request-writes.ts. Every function takes the viewer first
// and carries every rule in its SQL: reads filter by the Teams the viewer
// can see and by their Blocks; writes put their conditions in the WHERE
// clause. A request the viewer can't see is indistinguishable from one that
// doesn't exist.
import {
  deletionDate,
  type PrayerRequest,
  type PrayerRequestCounts,
  type PrayerRequestState,
} from "@prayerteam/domain";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { type FeedPosition, inTab, teamIsVisible, toPrayerRequest, visibleRequests } from "./prayer-request-rows.ts";
import { churchRetention } from "./retention-due.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";
import { one } from "./expect.ts";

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
  const counts = one(
    await db
      .select({ active: count("active"), answered: count("answered"), archived: count("archived") })
      .from(prayerRequest)
      .innerJoin(team, eq(team.id, prayerRequest.teamId))
      .where(
        and(
          eq(prayerRequest.teamId, teamId),
          teamVisibleTo(viewer),
          notBlockedBy(viewer, prayerRequest.requesterMemberId),
        ),
      ),
  );
  return counts;
}

// Get Prayer Request: null when it is missing or the viewer can't see it.
// The requester and Church Admins see when an Archived one is deleted; a
// Former member's request has no requester, so only Church Admins.
export async function getPrayerRequest(db: Database, viewer: MemberViewer, id: string): Promise<PrayerRequest | null> {
  const [row] = await visibleRequests(db, viewer, eq(prayerRequest.id, id));
  if (!row) return null;
  const request = toPrayerRequest(viewer, row);
  if (!row.archivedAt || !(request.isRequester || viewer.member.isChurchAdmin)) return request;
  const church = await churchRetention(db, viewer.member.churchId);
  const deletesOn = church && deletionDate(row.archivedAt, church.timeZone, church.retentionPeriod);
  return deletesOn ? { ...request, deletesOn } : request;
}
