// What the thread queries share (#57): the requests, Updates and Comments
// the viewer can see, and their mapping to the API's ThreadEntry. A Blocked
// Member's Comments are left out. Updates need no such check: only the
// requester writes them, and Blocking the requester hides the request.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";

// The Prayer Requests the viewer can see, with only what the thread needs.
export function threadRequests(db: Database, viewer: MemberViewer, where: SQL | undefined) {
  return db
    .select({ id: prayerRequest.id, archivedAt: prayerRequest.archivedAt })
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .where(and(teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId), where));
}

// The two tables share their columns, so one select serves both and their
// rows can be merged with UNION ALL.
function entries(
  db: Database,
  table: typeof comment | typeof prayerRequestUpdate,
  kind: ThreadEntry["kind"],
  where: SQL | undefined,
) {
  return db
    .select({
      kind: sql<ThreadEntry["kind"]>`${kind}::text`.as("kind"),
      id: table.id,
      authorMemberId: table.authorMemberId,
      authorName: account.name,
      body: table.body,
      createdAt: table.createdAt,
      position: sql<string>`${table.createdAt}::text`.as("position"),
    })
    .from(table)
    .leftJoin(member, eq(member.id, table.authorMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(where);
}

export function visibleComments(db: Database, viewer: MemberViewer, where: SQL | undefined) {
  return entries(db, comment, "comment", and(notBlockedBy(viewer, comment.authorMemberId), where));
}

export function visibleUpdates(db: Database, where: SQL | undefined) {
  return entries(db, prayerRequestUpdate, "update", where);
}

type EntryRow = Awaited<ReturnType<typeof entries>>[number];

export function toEntry(viewer: MemberViewer, row: EntryRow): ThreadEntry {
  return {
    kind: row.kind,
    id: row.id,
    author:
      row.authorMemberId && row.authorName !== null
        ? { kind: "member", id: row.authorMemberId, displayName: row.authorName }
        : { kind: "former_member" },
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    isAuthor: row.authorMemberId === viewer.member.id,
  };
}
