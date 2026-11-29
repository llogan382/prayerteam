// A Prayer Request's thread through the viewer (ADR 0004, #57): a request
// the viewer can't see is indistinguishable from a missing one.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { comment } from "../schema/comment.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import type { FeedPosition } from "./prayer-request-rows.ts";
import { threadRequests, toEntry, visibleComments, visibleUpdates } from "./thread-rows.ts";

// The thread: Updates and Comments merged, oldest first, `limit` entries
// after `after`. Ids are UUIDv7 across both tables, so (created_at, id)
// orders them all. Null when the viewer can't see the request.
export async function requestThread(
  db: Database,
  viewer: MemberViewer,
  input: { prayerRequestId: string; after: FeedPosition | undefined; limit: number },
): Promise<{ item: ThreadEntry; position: FeedPosition }[] | null> {
  const [request] = await threadRequests(db, viewer, eq(prayerRequest.id, input.prayerRequestId));
  if (!request) return null;
  const page = (table: { prayerRequestId: AnyPgColumn; createdAt: AnyPgColumn; id: AnyPgColumn }) =>
    and(
      eq(table.prayerRequestId, request.id),
      input.after
        ? sql`(${table.createdAt}, ${table.id}) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`
        : undefined,
    );
  const rows = await visibleUpdates(db, page(prayerRequestUpdate))
    .unionAll(visibleComments(db, viewer, page(comment)))
    .orderBy(sql`"created_at"`, sql`"id"`)
    .limit(input.limit);
  return rows.map((row) => ({ item: toEntry(viewer, row), position: { createdAt: row.position, id: row.id } }));
}
