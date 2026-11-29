// The visibility rules every viewer-scoped query builds on (ADR 0004).
import { and, eq, inArray, isNull, notInArray, or, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { team } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";

// The Teams the viewer can see: their own, or every Team in their Church
// for a Church Admin. Never another Church's.
export function teamVisibleTo(viewer: MemberViewer): SQL {
  const { churchId, isChurchAdmin, teamIds } = viewer.member;
  const inChurch = eq(team.churchId, churchId);
  return isChurchAdmin ? inChurch : and(inChurch, inArray(team.id, [...teamIds]))!;
}

// Content not posted by anyone the viewer has Blocked. A Former member's
// (no requester) always passes.
export function notBlockedBy(viewer: MemberViewer, author: AnyPgColumn): SQL {
  const blocked = viewer.member.blockedMemberIds;
  return blocked.length === 0 ? sql`true` : or(isNull(author), notInArray(author, [...blocked]))!;
}
