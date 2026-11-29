// What the thread queries share (#57): the requests and Comments the viewer
// can see, and their mapping to the API's ThreadEntry. A Blocked Member's
// Comments are left out.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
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

export function visibleComments(db: Database, viewer: MemberViewer, where: SQL | undefined) {
  return db
    .select({
      id: comment.id,
      authorMemberId: comment.authorMemberId,
      authorName: account.name,
      body: comment.body,
      createdAt: comment.createdAt,
      position: sql<string>`${comment.createdAt}::text`,
    })
    .from(comment)
    .leftJoin(member, eq(member.id, comment.authorMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(and(notBlockedBy(viewer, comment.authorMemberId), where));
}

type CommentRow = Awaited<ReturnType<typeof visibleComments>>[number];

export function toEntry(viewer: MemberViewer, row: CommentRow): ThreadEntry {
  return {
    kind: "comment",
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
