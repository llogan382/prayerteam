// Who prayed for a Prayer Request (#57), as columns of the Prayer Request
// reads, so the feed and the detail carry them in the same query.
import type { PrayerRequestPrayers } from "@prayerteam/domain";
import { sql } from "drizzle-orm";
import { account } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { prayedMark } from "../schema/prayed-mark.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";

// Every row is one person, a Former member's or a Blocked Member's too.
// Names: up to two others, most recent first, never the viewer, a Former
// member (no member_id) or anyone the viewer has Blocked (#20).
export function prayerColumns(viewer: MemberViewer) {
  const { id: viewerId, blockedMemberIds } = viewer.member;
  const notBlocked =
    blockedMemberIds.length === 0
      ? sql``
      : sql`and pm.member_id not in (${sql.join(
          blockedMemberIds.map((blocked) => sql`${blocked}::uuid`),
          sql`, `,
        )})`;
  return {
    prayedPeople: sql<number>`(select count(*)::int from ${prayedMark} where ${prayedMark.prayerRequestId} = ${prayerRequest.id})`,
    viewerHasPrayed: sql<boolean>`exists (
      select 1 from ${prayedMark}
      where ${prayedMark.prayerRequestId} = ${prayerRequest.id} and ${prayedMark.memberId} = ${viewerId}::uuid
    )`,
    prayedBy: sql<string[]>`(
      select coalesce(array_agg(names.name order by names.last_marked_at desc), '{}') from (
        select pa.name, pm.last_marked_at from ${prayedMark} pm
        join ${member} pmm on pmm.id = pm.member_id
        join ${account} pa on pa.id = pmm.account_id
        where pm.prayer_request_id = ${prayerRequest.id} and pm.member_id <> ${viewerId}::uuid ${notBlocked}
        order by pm.last_marked_at desc, pm.id desc
        limit 2
      ) names
    )`,
  };
}

export function toPrayers(row: {
  prayedPeople: number;
  prayedBy: string[];
  viewerHasPrayed: boolean;
}): PrayerRequestPrayers {
  return { people: row.prayedPeople, prayedBy: row.prayedBy, viewerHasPrayed: row.viewerHasPrayed };
}
