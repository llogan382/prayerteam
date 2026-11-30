// A Team's Weekly Summary (ADR 0009, #52): what leaves the app for people
// who don't use it. Only a Church Admin may produce one. It ignores the
// Admin's own Blocks, since it isn't their personal view, and never carries
// Comments, Prayed Marks or a Submitter's email. Updates are the news it
// carries out (#57).
import type { PrayerRequestAuthor, PrayerRequestSubmitter } from "@prayerteam/domain";
import { and, asc, desc, eq, exists, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { church, member, team } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";
import { teamVisibleTo } from "./visibility.ts";

const weeklySummaryDays = 7;

export interface WeeklySummaryEntry {
  requester: PrayerRequestAuthor;
  submitter: PrayerRequestSubmitter | null;
  title: string;
  details: string | null;
  createdAt: Date;
  answeredAt: Date | null;
  // Every Update it has had, oldest first, not only this week's.
  updates: { body: string; createdAt: Date }[];
}

export interface WeeklySummary {
  churchName: string;
  // An IANA zone: the summary's dates are in the Church's time.
  timeZone: string;
  teamName: string;
  from: Date;
  to: Date;
  // Answered first, then newest first.
  entries: WeeklySummaryEntry[];
}

// The rolling window is the seven days up to `now`, by server time. A
// request qualifies if it was posted, given an Update or marked Answered in
// it, and isn't Archived now.
export async function weeklySummary(
  db: Database,
  viewer: MemberViewer,
  teamId: string,
  now: Date,
): Promise<Written<WeeklySummary, "not_church_admin">> {
  const [header] = await db
    .select({ churchName: church.name, timeZone: church.timeZone, teamName: team.name })
    .from(team)
    .innerJoin(church, eq(church.id, team.churchId))
    .where(and(eq(team.id, teamId), teamVisibleTo(viewer)));
  if (!header) return refused("not_found");
  if (!viewer.member.isChurchAdmin) return refused("not_church_admin");

  const from = new Date(now.getTime() - weeklySummaryDays * 24 * 60 * 60 * 1000);
  const inWindow = (column: AnyPgColumn) => and(gte(column, from), lte(column, now));
  const rows = await db
    .select({
      id: prayerRequest.id,
      requesterMemberId: prayerRequest.requesterMemberId,
      requesterName: account.name,
      forSubmitter: prayerRequest.forSubmitter,
      submitterName: prayerRequest.submitterName,
      title: prayerRequest.title,
      details: prayerRequest.details,
      createdAt: prayerRequest.createdAt,
      answeredAt: prayerRequest.answeredAt,
    })
    .from(prayerRequest)
    .leftJoin(member, eq(member.id, prayerRequest.requesterMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(
      and(
        eq(prayerRequest.teamId, teamId),
        isNull(prayerRequest.archivedAt),
        or(
          inWindow(prayerRequest.createdAt),
          inWindow(prayerRequest.answeredAt),
          exists(
            db
              .select({ id: prayerRequestUpdate.id })
              .from(prayerRequestUpdate)
              .where(
                and(eq(prayerRequestUpdate.prayerRequestId, prayerRequest.id), inWindow(prayerRequestUpdate.createdAt)),
              ),
          ),
        ),
      ),
    )
    .orderBy(sql`${prayerRequest.answeredAt} is null`, desc(prayerRequest.createdAt), desc(prayerRequest.id));

  const updates =
    rows.length === 0
      ? []
      : await db
          .select({
            prayerRequestId: prayerRequestUpdate.prayerRequestId,
            body: prayerRequestUpdate.body,
            createdAt: prayerRequestUpdate.createdAt,
          })
          .from(prayerRequestUpdate)
          .where(
            and(
              inArray(
                prayerRequestUpdate.prayerRequestId,
                rows.map((row) => row.id),
              ),
              lte(prayerRequestUpdate.createdAt, now),
            ),
          )
          .orderBy(asc(prayerRequestUpdate.createdAt), asc(prayerRequestUpdate.id));

  const entries = rows.map((row): WeeklySummaryEntry => ({
    requester:
      row.requesterMemberId && row.requesterName !== null
        ? { kind: "member", id: row.requesterMemberId, displayName: row.requesterName }
        : { kind: "former_member" },
    submitter: !row.forSubmitter
      ? null
      : row.submitterName === null
        ? { kind: "anonymous" }
        : { kind: "named", name: row.submitterName },
    title: row.title,
    details: row.details,
    createdAt: row.createdAt,
    answeredAt: row.answeredAt,
    updates: updates
      .filter((update) => update.prayerRequestId === row.id)
      .map(({ body, createdAt }) => ({ body, createdAt })),
  }));
  return { ok: true, value: { ...header, from, to: now, entries } };
}
