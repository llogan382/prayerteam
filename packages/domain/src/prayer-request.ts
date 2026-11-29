import { z } from "zod";
import { ListQuery, Page } from "./pagination.ts";

// Who posted a Prayer Request: a Member, or a Former member once they've
// left (ADR 0006, #23), who has no id and no name.
export const PrayerRequestAuthor = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("member"), id: z.uuid(), displayName: z.string() }),
  z.object({ kind: z.literal("former_member") }),
]);
export type PrayerRequestAuthor = z.infer<typeof PrayerRequestAuthor>;

// Derived, never stored (#33): Archived if archived, else Answered if
// answered, else Active. Each is also a tab of the Team feed.
export const prayerRequestStates = ["active", "answered", "archived"] as const;
export const PrayerRequestState = z.enum(prayerRequestStates);
export type PrayerRequestState = z.infer<typeof PrayerRequestState>;

export const PrayerRequest = z.object({
  id: z.uuid(),
  teamId: z.uuid(),
  requester: PrayerRequestAuthor,
  // Whether the viewer posted it, so the app knows which actions to show.
  isRequester: z.boolean(),
  title: z.string(),
  details: z.string().nullable(),
  state: PrayerRequestState,
  createdAt: z.iso.datetime({ offset: true }),
});
export type PrayerRequest = z.infer<typeof PrayerRequest>;

// GET /api/teams/{teamId}/prayer-requests: one tab, newest first.
export const PrayerRequestFeedQuery = ListQuery.extend({ tab: PrayerRequestState.default("active") });
export type PrayerRequestFeedQuery = z.infer<typeof PrayerRequestFeedQuery>;
export const PrayerRequestPage = Page(PrayerRequest);
export type PrayerRequestPage = z.infer<typeof PrayerRequestPage>;

// GET /api/teams/{teamId}/prayer-request-counts: how many in each tab.
export const PrayerRequestCounts = z.object({ active: z.int(), answered: z.int(), archived: z.int() });
export type PrayerRequestCounts = z.infer<typeof PrayerRequestCounts>;

export const prayerRequestLimits = { title: 120, details: 4000 } as const;

// POST /api/teams/{teamId}/prayer-requests. Surrounding spaces are trimmed;
// empty details are none.
export const NewPrayerRequest = z.object({
  title: z.string().trim().min(1, "Give your request a title.").max(prayerRequestLimits.title, `Keep the title to ${prayerRequestLimits.title} characters.`),
  details: z
    .string()
    .trim()
    .max(prayerRequestLimits.details, `Keep the details to ${prayerRequestLimits.details} characters.`)
    .optional(),
});
export type NewPrayerRequest = z.infer<typeof NewPrayerRequest>;
