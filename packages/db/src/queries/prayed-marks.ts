// Leave a Prayed Mark (#57) through the viewer (ADR 0004): the insert runs
// only if every rule holds, checked in the same statement.
import type { PrayerRequestPrayers } from "@prayerteam/domain";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team, teamMembership } from "../schema/church.ts";
import { prayedMark } from "../schema/prayed-mark.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";
import { getPrayerRequest } from "./prayer-requests.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";

type PrayRefusal = "not_team_member" | "prayer_request_archived" | "cannot_pray_own_request";

// Never idempotent: each call is another prayer. The viewer must see the
// request, be a Member of its Team, not be its requester, and it must not
// be Archived. A repeat prayer adds to the viewer's one row.
export async function leavePrayedMark(db: Database, viewer: MemberViewer, id: string): Promise<Written<PrayerRequestPrayers, PrayRefusal>> {
  const marked = await db
    .insert(prayedMark)
    .select(
      db
        .select({ prayerRequestId: prayerRequest.id, memberId: sql`${viewer.member.id}::uuid`.as("member_id") })
        .from(prayerRequest)
        .innerJoin(team, eq(team.id, prayerRequest.teamId))
        .innerJoin(teamMembership, and(eq(teamMembership.teamId, team.id), eq(teamMembership.memberId, viewer.member.id)))
        .where(
          and(
            eq(prayerRequest.id, id),
            teamVisibleTo(viewer),
            notBlockedBy(viewer, prayerRequest.requesterMemberId),
            isNull(prayerRequest.archivedAt),
            sql`${prayerRequest.requesterMemberId} is distinct from ${viewer.member.id}::uuid`,
          ),
        ),
    )
    .onConflictDoUpdate({
      target: [prayedMark.prayerRequestId, prayedMark.memberId],
      set: { markCount: sql`${prayedMark.markCount} + 1`, lastMarkedAt: sql`now()` },
    })
    .returning({ id: prayedMark.id });
  const current = await getPrayerRequest(db, viewer, id);
  if (marked.length > 0) return { ok: true, value: current!.prayers };
  // Zero rows: the follow-up read, itself viewer-scoped, picks the reason.
  if (!current) return refused("not_found");
  if (current.state === "archived") return refused("prayer_request_archived");
  if (current.isRequester) return refused("cannot_pray_own_request");
  return refused("not_team_member");
}
