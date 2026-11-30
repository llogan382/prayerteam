// The Weekly Summary as plain text (ADR 0009, #52), for a Church Admin to
// paste into an email or attach. Pure: the dates are in the Church's time
// zone, so the same summary reads the same wherever it is produced.
import type { WeeklySummary, WeeklySummaryEntry } from "@prayerteam/db";

const rule = "----------------------------------------";

function dateIn(timeZone: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, ...options });
  return (date: Date) => format.format(date);
}

function entryText(entry: WeeklySummaryEntry, day: (date: Date) => string): string {
  const requester = entry.requester.kind === "member" ? entry.requester.displayName : "Former member";
  const forWhom = entry.submitter
    ? ` for ${entry.submitter.kind === "named" ? entry.submitter.name : "Anonymous"}`
    : "";
  const answered = entry.answeredAt ? ` Answered on ${day(entry.answeredAt)}.` : "";
  const lines = [
    entry.answeredAt ? `ANSWERED: ${entry.title}` : entry.title,
    `Posted by ${requester}${forWhom} on ${day(entry.createdAt)}.${answered}`,
  ];
  if (entry.details) lines.push("", entry.details);
  for (const update of entry.updates) lines.push("", `Update on ${day(update.createdAt)}:`, update.body);
  return lines.join("\n");
}

function countLine(entries: readonly WeeklySummaryEntry[]): string {
  if (entries.length === 0) return "No Prayer Requests were posted, updated or answered this week.";
  const answered = entries.filter((entry) => entry.answeredAt).length;
  const requests = entries.length === 1 ? "1 Prayer Request" : `${entries.length} Prayer Requests`;
  return `${requests} this week, ${answered} answered.`;
}

export function formatWeeklySummary(summary: WeeklySummary): string {
  const full = dateIn(summary.timeZone, { month: "long", day: "numeric", year: "numeric" });
  const day = dateIn(summary.timeZone, { month: "long", day: "numeric" });
  const header = [
    `Weekly Summary: ${summary.teamName}, ${summary.churchName}`,
    `${full(summary.from)} to ${full(summary.to)}`,
    "",
    countLine(summary.entries),
  ];
  const blocks = [header.join("\n"), ...summary.entries.map((entry) => entryText(entry, day))];
  return `${blocks.join(`\n\n${rule}\n\n`)}\n`;
}

// "<team>-weekly-summary-<date>.txt": the Team's name as lowercase ASCII
// words, and the date it was produced in the Church's time zone.
export function weeklySummaryFilename(summary: WeeklySummary): string {
  const slug = summary.teamName
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");
  const date = dateIn(summary.timeZone, { year: "numeric", month: "2-digit", day: "2-digit" });
  const [month, dayOfMonth, year] = date(summary.to).split("/");
  return `${slug || "team"}-weekly-summary-${year}-${month}-${dayOfMonth}.txt`;
}
