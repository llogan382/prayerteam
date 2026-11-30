// Writing Updates through the viewer (ADR 0004, #57): the requester's news
// on their own Prayer Request, or a Church Admin's once it has passed to
// them (#23). Like the requester's other actions (#33), anyone else gets
// not_found, whether the request exists or not.
import type { ThreadEntry } from "@prayerteam/domain";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";
import { getPrayerRequest } from "./prayer-requests.ts";
import { threadRequests, toEntry, visibleUpdates } from "./thread-rows.ts";
import { managedBy, teamVisibleTo } from "./visibility.ts";
import { one } from "./expect.ts";

// Post Update: the insert runs only on a request the viewer manages (their
// own, or a Former member's for a Submitter if a Church Admin), in a Team
// they can see, while it isn't Archived, checked in the same statement.
export async function postUpdate(
  db: Database,
  viewer: MemberViewer,
  prayerRequestId: string,
  body: string,
): Promise<Written<ThreadEntry, "prayer_request_archived">> {
  const inserted = await db
    .insert(prayerRequestUpdate)
    .select(
      db
        .select({
          prayerRequestId: prayerRequest.id,
          authorMemberId: sql`${viewer.member.id}::uuid`.as("author_member_id"),
          body: sql`${body}`.as("body"),
        })
        .from(prayerRequest)
        .innerJoin(team, eq(team.id, prayerRequest.teamId))
        .where(
          and(
            eq(prayerRequest.id, prayerRequestId),
            managedBy(viewer),
            teamVisibleTo(viewer),
            isNull(prayerRequest.archivedAt),
          ),
        ),
    )
    .returning({ id: prayerRequestUpdate.id });
  if (inserted.length > 0) {
    const row = one(await visibleUpdates(db, eq(prayerRequestUpdate.id, one(inserted).id)));
    return { ok: true, value: toEntry(viewer, row) };
  }
  // Zero rows: only the requester learns that their request is Archived.
  const current = await getPrayerRequest(db, viewer, prayerRequestId);
  return refused(current?.canManage && current.state === "archived" ? "prayer_request_archived" : "not_found");
}

// Delete Update: only its author, on a request they can still see that
// isn't Archived. Anyone else's, or a missing one, is not_found.
export async function deleteUpdate(
  db: Database,
  viewer: MemberViewer,
  id: string,
): Promise<Written<null, "prayer_request_archived">> {
  const own = and(eq(prayerRequestUpdate.id, id), eq(prayerRequestUpdate.authorMemberId, viewer.member.id));
  const writable = threadRequests(db, viewer, isNull(prayerRequest.archivedAt)).as("writable");
  const deleted = await db
    .delete(prayerRequestUpdate)
    .where(and(own, inArray(prayerRequestUpdate.prayerRequestId, db.select({ id: writable.id }).from(writable))))
    .returning({ id: prayerRequestUpdate.id });
  if (deleted.length > 0) return { ok: true, value: null };
  const [request] = await threadRequests(
    db,
    viewer,
    inArray(
      prayerRequest.id,
      db.select({ id: prayerRequestUpdate.prayerRequestId }).from(prayerRequestUpdate).where(own),
    ),
  );
  return refused(request?.archivedAt ? "prayer_request_archived" : "not_found");
}
