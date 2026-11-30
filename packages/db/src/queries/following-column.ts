// A column of the Prayer Request reads (#22): whether the viewer is
// Following the request.
import { sql } from "drizzle-orm";
import { following } from "../schema/following.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";

export function isFollowingColumn(viewer: MemberViewer) {
  return sql<boolean>`exists (
    select 1 from ${following}
    where ${following.prayerRequestId} = ${prayerRequest.id} and ${following.memberId} = ${viewer.member.id}::uuid and ${following.isFollowing}
  )`;
}
