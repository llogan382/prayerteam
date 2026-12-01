import { z } from "zod";

// How long a Church keeps Archived Prayer Requests (ADR 0008, #35). The
// clock starts when a request is archived; Never keeps them forever.
export const retentionPeriods = ["six_months", "one_year", "two_years", "never"] as const;
export const RetentionPeriod = z.enum(retentionPeriods);
export type RetentionPeriod = z.infer<typeof RetentionPeriod>;

// Calendar months each period lasts; Never has none.
export const retentionMonths: Record<RetentionPeriod, number | null> = {
  six_months: 6,
  one_year: 12,
  two_years: 24,
  never: null,
};

// Whether `next` keeps Archived Prayer Requests for less time than
// `current`: only then can a change delete anything sooner (#35).
export function shortensRetention(current: RetentionPeriod, next: RetentionPeriod): boolean {
  const [from, to] = [retentionMonths[current], retentionMonths[next]];
  return to !== null && (from === null || to < from);
}

// GET /api/church/settings: a Church Admin's settings for their Church.
export const ChurchSettings = z.object({ retentionPeriod: RetentionPeriod });
export type ChurchSettings = z.infer<typeof ChurchSettings>;

// PUT /api/church/settings. Shortening the period so that Archived Prayer
// Requests are deleted within a day needs `confirmedDeletionCount`, equal to
// how many: GET /api/church/retention-preview tells the app.
export const ChurchSettingsChange = ChurchSettings.extend({
  confirmedDeletionCount: z.int().min(0).optional(),
});
export type ChurchSettingsChange = z.infer<typeof ChurchSettingsChange>;

export const RetentionPreviewQuery = z.object({ period: RetentionPeriod });
export type RetentionPreviewQuery = z.infer<typeof RetentionPreviewQuery>;

// How many Archived Prayer Requests the purge would delete by the end of
// the Church's next local day, were `period` in force.
export const RetentionPreview = z.object({ deletionCount: z.int() });
export type RetentionPreview = z.infer<typeof RetentionPreview>;

// The calendar date, YYYY-MM-DD, of `instant` in `timeZone`.
function localDate(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(instant)
    .reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// `date` plus `months` calendar months; a day the month doesn't have (the
// 29th to 31st) becomes its last day, as Postgres's date + interval does.
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

// The day an Archived Prayer Request is deleted (ADR 0008): its archived
// date in the Church's time zone plus the period. The first purge run on or
// after that local date deletes it. Null for Never. The purge's SQL
// (packages/db/src/queries/retention-due.ts) computes the same date.
export function deletionDate(archivedAt: Date, timeZone: string, period: RetentionPeriod): string | null {
  const months = retentionMonths[period];
  return months === null ? null : addMonths(localDate(archivedAt, timeZone), months);
}

// The daily retention purge's payload: none, since each run purges whatever
// is due in every Church.
export const RetentionPurgeJobPayload = z.object({});
