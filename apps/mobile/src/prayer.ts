import type { PrayerRequestAuthor, PrayerRequestState, PrayerRequestSubmitter } from "@prayerteam/domain";
import { queryClient } from "./query-client";

// Shared by the Team feed, detail and compose screens (#33).

export const tabLabels: Record<PrayerRequestState, string> = {
  active: "Active",
  answered: "Answered",
  archived: "Archived",
};

export function authorName(author: PrayerRequestAuthor): string {
  return author.kind === "member" ? author.displayName : "Former member";
}

// Who the Requester posted it for, when not themselves (#51).
export function forLine(submitter: PrayerRequestSubmitter | null): string {
  if (!submitter) return "";
  return ` · for ${submitter.kind === "named" ? submitter.name : "Anonymous"}`;
}

// "just now", "5m", "3h", "2d", then the date.
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

// A calendar day the API sends as YYYY-MM-DD, already in the Church's time
// zone (#35), such as "3 March 2028": shown as that day wherever the phone is.
export function calendarDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// After any change to Prayer Requests or Blocks: feeds, counts and details
// all refetch, so every screen shows what the API now says.
export function refreshAll(): Promise<void> {
  return queryClient.invalidateQueries();
}
