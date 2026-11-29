// How many Comments a Prayer Request has (#57), as a column of the Prayer
// Request reads. A Blocked Member's Comments aren't counted, as they aren't
// shown (#20).
import { and, eq, sql } from "drizzle-orm";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { notBlockedBy } from "./visibility.ts";

export function commentCountColumn(viewer: MemberViewer) {
  return sql<number>`(select count(*)::int from ${comment} where ${and(eq(comment.prayerRequestId, prayerRequest.id), notBlockedBy(viewer, comment.authorMemberId))})`;
}
