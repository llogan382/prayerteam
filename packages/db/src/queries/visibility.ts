// The visibility rules every viewer-scoped query builds on (ADR 0004).
import { and, eq, inArray, isNull, notInArray, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { member, team, teamMembership } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import type { MemberViewer } from "../viewer.ts";
import { allOf, anyOf } from "./expect.ts";

// The viewer's own Member row, only while they are a Church Admin.
export function asChurchAdmin(viewer: MemberViewer): SQL | undefined {
  return and(
    eq(member.id, viewer.member.id),
    eq(member.churchId, viewer.member.churchId),
    eq(member.isChurchAdmin, true),
  );
}

// The Teams the viewer can see: their own, or every Team in their Church
// for a Church Admin. Never another Church's.
export function teamVisibleTo(viewer: MemberViewer): SQL {
  const { churchId, isChurchAdmin, teamIds } = viewer.member;
  const inChurch = eq(team.churchId, churchId);
  return isChurchAdmin ? inChurch : allOf(inChurch, inArray(team.id, [...teamIds]));
}

// Content not posted by anyone the viewer has Blocked. A Former member's
// (no requester) always passes.
export function notBlockedBy(viewer: MemberViewer, author: AnyPgColumn): SQL {
  const blocked = viewer.member.blockedMemberIds;
  return blocked.length === 0 ? sql`true` : anyOf(isNull(author), notInArray(author, [...blocked]));
}

// The Prayer Requests the viewer manages (ADR 0006, #23): their own, and
// for a Church Admin, ones posted for a Submitter by a Former member (a
// requester with no Account) they haven't Blocked. Needs teamVisibleTo
// beside it, which keeps a Church Admin to their own Church.
export function managedBy(viewer: MemberViewer): SQL {
  const own = eq(prayerRequest.requesterMemberId, viewer.member.id);
  if (!viewer.member.isChurchAdmin) return own;
  const fromFormerMember = sql`not exists (select 1 from ${member} where ${member.id} = ${prayerRequest.requesterMemberId} and ${member.accountId} is not null)`;
  return anyOf(
    own,
    and(eq(prayerRequest.forSubmitter, true), fromFormerMember, notBlockedBy(viewer, prayerRequest.requesterMemberId)),
  );
}

// A Prayer Request a Member of its Team may write on (#57): one the viewer
// can see, in a Team they belong to (not a Church Admin looking in), and not
// Archived. Membership is checked in the statement itself. Needs `team`
// joined, for teamVisibleTo.
export function writableByTeamMember(viewer: MemberViewer, prayerRequestId: string): SQL {
  return allOf(
    eq(prayerRequest.id, prayerRequestId),
    teamVisibleTo(viewer),
    notBlockedBy(viewer, prayerRequest.requesterMemberId),
    isNull(prayerRequest.archivedAt),
    sql`exists (select 1 from ${teamMembership} where ${teamMembership.teamId} = ${prayerRequest.teamId} and ${teamMembership.memberId} = ${viewer.member.id}::uuid)`,
  );
}
