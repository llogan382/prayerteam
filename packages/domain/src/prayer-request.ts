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

// Who a Prayer Request is for when a Member posted it for a Submitter
// (GLOSSARY.md, #51): someone who emailed it in, named or anonymous. The
// email is there only for the Requester and Church Admins.
export const PrayerRequestSubmitter = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("named"), name: z.string(), email: z.string().optional() }),
  z.object({ kind: z.literal("anonymous") }),
]);
export type PrayerRequestSubmitter = z.infer<typeof PrayerRequestSubmitter>;

// Who prayed (#57), counting people, not marks: one Member may pray many
// times. `prayedBy` names up to two other Members, most recent first, never
// the viewer, a Former member or anyone the viewer has Blocked, so the app
// can say "Prayed by you, Ann and 3 more".
export const PrayerRequestPrayers = z.object({
  people: z.int(),
  prayedBy: z.array(z.string()),
  viewerHasPrayed: z.boolean(),
});
export type PrayerRequestPrayers = z.infer<typeof PrayerRequestPrayers>;

// The requester's newest Update (#57), for the feed card.
export const PrayerRequestLatestUpdate = z.object({ body: z.string(), createdAt: z.iso.datetime({ offset: true }) });
export type PrayerRequestLatestUpdate = z.infer<typeof PrayerRequestLatestUpdate>;

export const PrayerRequest = z.object({
  id: z.uuid(),
  teamId: z.uuid(),
  requester: PrayerRequestAuthor,
  // Null when the Requester posted it for themselves.
  submitter: PrayerRequestSubmitter.nullable(),
  // Whether the viewer posted it, so the app knows which actions to show.
  isRequester: z.boolean(),
  // Whether the viewer manages it (Updates, Answered, Archive): its
  // Requester, or a Church Admin once a Former member's request for a
  // Submitter has passed to them (ADR 0006, #23).
  canManage: z.boolean(),
  title: z.string(),
  details: z.string().nullable(),
  state: PrayerRequestState,
  prayers: PrayerRequestPrayers,
  // Comments the viewer can see: a Blocked Member's aren't counted (#20).
  commentCount: z.int(),
  latestUpdate: PrayerRequestLatestUpdate.nullable(),
  // Whether the viewer is Following it (#22): told of its Updates, Comments
  // and Answered.
  isFollowing: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  // Detail only, for the requester and Church Admins: the calendar day, in
  // the Church's time zone, an Archived request is deleted on (ADR 0008,
  // #35). Absent when the Church keeps them forever.
  deletesOn: z.iso.date().optional(),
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

export const prayerRequestLimits = { title: 120, details: 4000, submitterName: 100, submitterEmail: 254 } as const;

// Who a new Prayer Request is for, when not the Requester. An empty email
// is none.
const NewSubmitter = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("named"),
    name: z
      .string()
      .trim()
      .min(1, "Give their name, or choose Anonymous.")
      .max(prayerRequestLimits.submitterName, `Keep the name to ${prayerRequestLimits.submitterName} characters.`),
    email: z
      .string()
      .trim()
      .max(prayerRequestLimits.submitterEmail, `Keep the email to ${prayerRequestLimits.submitterEmail} characters.`)
      .refine((email) => email === "" || z.email().safeParse(email).success, "Enter a valid email address.")
      .optional(),
  }),
  z.object({ kind: z.literal("anonymous") }),
]);

// POST /api/teams/{teamId}/prayer-requests. Surrounding spaces are trimmed;
// empty details are none. No submitter means the Requester posts it for
// themselves.
export const NewPrayerRequest = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give your request a title.")
    .max(prayerRequestLimits.title, `Keep the title to ${prayerRequestLimits.title} characters.`),
  details: z
    .string()
    .trim()
    .max(prayerRequestLimits.details, `Keep the details to ${prayerRequestLimits.details} characters.`)
    .optional(),
  submitter: NewSubmitter.optional(),
});
export type NewPrayerRequest = z.infer<typeof NewPrayerRequest>;
