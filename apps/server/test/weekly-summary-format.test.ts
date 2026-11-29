import type { WeeklySummary, WeeklySummaryEntry } from "@prayerteam/db";
import { describe, expect, it } from "vitest";
import { formatWeeklySummary, weeklySummaryFilename } from "../src/weekly-summary/format.ts";

// The plain-text Weekly Summary (#52), on its own.
const ann = { kind: "member", id: "0196f5b2-0000-7000-8000-000000000001", displayName: "Ann" } as const;

function summary(entries: WeeklySummaryEntry[], overrides: Partial<WeeklySummary> = {}): WeeklySummary {
  return {
    churchName: "Grace Fellowship",
    teamName: "Everyone",
    timeZone: "America/Chicago",
    from: new Date("2026-11-22T18:00:00Z"),
    to: new Date("2026-11-29T18:00:00Z"),
    entries,
    ...overrides,
  };
}

function entry(overrides: Partial<WeeklySummaryEntry> = {}): WeeklySummaryEntry {
  return {
    requester: ann,
    submitter: null,
    title: "Job interview",
    details: null,
    createdAt: new Date("2026-11-26T15:00:00Z"),
    answeredAt: null,
    updates: [],
    ...overrides,
  };
}

describe("formatWeeklySummary", () => {
  it("heads it with the Team, the Church and the window, in the Church's time zone", () => {
    // 03:00 UTC on the 23rd is still the 22nd in Chicago.
    const text = formatWeeklySummary(summary([], { from: new Date("2026-11-23T03:00:00Z") }));
    expect(text).toBe(
      "Weekly Summary: Everyone, Grace Fellowship\nNovember 22, 2026 to November 29, 2026\n\nNo Prayer Requests were posted, updated or answered this week.\n",
    );
  });

  it("lists each entry with its Requester, details and dates, separated by a rule", () => {
    const text = formatWeeklySummary(
      summary([
        entry({ title: "Healing for Ruth", details: "She is home.", answeredAt: new Date("2026-11-27T15:00:00Z") }),
        entry({ title: "Job interview" }),
      ]),
    );
    expect(text).toContain("2 Prayer Requests this week, 1 answered.");
    expect(text).toContain(
      "ANSWERED: Healing for Ruth\nPosted by Ann on November 26. Answered on November 27.\n\nShe is home.\n\n----------------------------------------\n\nJob interview\nPosted by Ann on November 26.\n",
    );
  });

  it.each([
    ["a named Submitter", { submitter: { kind: "named", name: "Ruth Field" } }, "Posted by Ann for Ruth Field on"],
    ["an anonymous Submitter", { submitter: { kind: "anonymous" } }, "Posted by Ann for Anonymous on"],
    ["no Submitter", {}, "Posted by Ann on"],
    ["a Former member", { requester: { kind: "former_member" } }, "Posted by Former member on"],
  ] as const)("names who posted it and who it's for, with %s", (_, overrides, line) => {
    expect(formatWeeklySummary(summary([entry(overrides)]))).toContain(`Job interview\n${line} November 26.`);
  });

  it("lists its Updates after the details, oldest first, dated in the Church's time zone", () => {
    const updates = [
      // 03:00 UTC on the 28th is still the 27th in Chicago.
      { body: "Surgery went well.", createdAt: new Date("2026-11-28T03:00:00Z") },
      { body: "Home now.\nThank you all.", createdAt: new Date("2026-11-29T15:00:00Z") },
    ];
    expect(formatWeeklySummary(summary([entry({ details: "Mum's surgery.", updates })]))).toContain(
      "Job interview\nPosted by Ann on November 26.\n\nMum's surgery.\n\nUpdate on November 27:\nSurgery went well.\n\nUpdate on November 29:\nHome now.\nThank you all.\n",
    );
  });

  it("counts one Prayer Request in the singular", () => {
    expect(formatWeeklySummary(summary([entry()]))).toContain("1 Prayer Request this week, 0 answered.");
  });
});

describe("weeklySummaryFilename", () => {
  it("slugs the Team's name and dates it in the Church's time zone", () => {
    // 03:00 UTC on the 30th is still the 29th in Chicago.
    const named = summary([], { teamName: "Men's Bible Study", to: new Date("2026-11-30T03:00:00Z") });
    expect(weeklySummaryFilename(named)).toBe("men-s-bible-study-weekly-summary-2026-11-29.txt");
  });

  it("falls back to 'team' when nothing of the name is ASCII", () => {
    expect(weeklySummaryFilename(summary([], { teamName: "祈り" }))).toBe("team-weekly-summary-2026-11-29.txt");
  });
});
