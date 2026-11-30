// Following (GLOSSARY.md, #22) through the viewer (ADR 0004).
import type { PrayerRequest } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team } from "../schema/church.ts";
import { following } from "../schema/following.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { getPrayerRequest } from "./prayer-requests.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";

// Posting, praying and Commenting follow the request, in the write's own
// transaction, unless the Member already has a relation with it: an
// unfollow sticks.
export async function followAutomatically(db: Database, memberId: string, prayerRequestId: string): Promise<void> {
  await db.insert(following).values({ memberId, prayerRequestId, isFollowing: true }).onConflictDoNothing();
}

// Follow or unfollow by hand: any request the viewer can see, checked in
// the same statement. Idempotent.
export async function setFollowing(
  db: Database,
  viewer: MemberViewer,
  id: string,
  isFollowing: boolean,
): Promise<PrayerRequest | null> {
  await db
    .insert(following)
    .select(
      db
        .select({
          memberId: sql`${viewer.member.id}::uuid`.as("member_id"),
          prayerRequestId: prayerRequest.id,
          isFollowing: sql`${isFollowing}::boolean`.as("is_following"),
        })
        .from(prayerRequest)
        .innerJoin(team, eq(team.id, prayerRequest.teamId))
        .where(
          and(eq(prayerRequest.id, id), teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId)),
        ),
    )
    .onConflictDoUpdate({ target: [following.memberId, following.prayerRequestId], set: { isFollowing } });
  return getPrayerRequest(db, viewer, id);
}
