// A Prayer Request's thread through the viewer (ADR 0004, #57): a request
// the viewer can't see is indistinguishable from a missing one.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import type { FeedPosition } from "./prayer-request-rows.ts";
import { threadRequests, toEntry, visibleComments } from "./thread-rows.ts";

// The thread: oldest first, `limit` entries after `after`. Null when the
// viewer can't see the request.
export async function requestThread(
  db: Database,
  viewer: MemberViewer,
  input: { prayerRequestId: string; after: FeedPosition | undefined; limit: number },
): Promise<{ item: ThreadEntry; position: FeedPosition }[] | null> {
  const [request] = await threadRequests(db, viewer, eq(prayerRequest.id, input.prayerRequestId));
  if (!request) return null;
  const after = input.after
    ? sql`(${comment.createdAt}, ${comment.id}) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`
    : undefined;
  const rows = await visibleComments(db, viewer, and(eq(comment.prayerRequestId, request.id), after))
    .orderBy(asc(comment.createdAt), asc(comment.id))
    .limit(input.limit);
  return rows.map((row) => ({ item: toEntry(viewer, row), position: { createdAt: row.position, id: row.id } }));
}
