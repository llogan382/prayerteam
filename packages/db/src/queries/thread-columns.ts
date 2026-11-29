// What a Prayer Request's thread adds to its reads (#57), as columns: how
// many Comments it has, and its newest Update for the feed card. A Blocked
// Member's Comments aren't counted, as they aren't shown (#20).
import type { PrayerRequestLatestUpdate } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { notBlockedBy } from "./visibility.ts";

export function threadColumns(viewer: MemberViewer) {
  return {
    commentCount: sql<number>`(select count(*)::int from ${comment} where ${and(eq(comment.prayerRequestId, prayerRequest.id), notBlockedBy(viewer, comment.authorMemberId))})`,
    // Postgres's own text for the timestamp, as json; toThread reads it back.
    latestUpdate: sql<{ body: string; createdAt: string } | null>`(
      select json_build_object('body', ${prayerRequestUpdate.body}, 'createdAt', ${prayerRequestUpdate.createdAt})
      from ${prayerRequestUpdate} where ${eq(prayerRequestUpdate.prayerRequestId, prayerRequest.id)}
      order by ${prayerRequestUpdate.createdAt} desc, ${prayerRequestUpdate.id} desc limit 1)`,
  };
}

export function toThread(row: {
  commentCount: number;
  latestUpdate: { body: string; createdAt: string } | null;
}): { commentCount: number; latestUpdate: PrayerRequestLatestUpdate | null } {
  const latest = row.latestUpdate;
  return {
    commentCount: row.commentCount,
    latestUpdate: latest ? { body: latest.body, createdAt: new Date(latest.createdAt).toISOString() } : null,
  };
}
