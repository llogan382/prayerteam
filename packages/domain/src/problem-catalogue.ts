import { z } from "zod";

// Every API error is an RFC 9457 problem with a stable machine `code`. The
// app branches on `code`, never on `title` or `detail` (ADR 0002). Later
// specs add codes; existing ones never change meaning.
// The catalogue: each code with the statuses it is sent with. The first is
// the default; another must be named, and must be listed here.
// - validation_failed: the request is invalid. Either fields fail their
//   schema (400, one `errors` entry each) or the request itself is malformed,
//   such as unparseable JSON, a body that is too large, a parameter that is
//   too long or an unsupported content type (400, 413, 414 or 415, with
//   `detail`).
// - internal_error: the catch-all. 500 from the API; the client also makes
//   one when something other than the API answered (502, or the 5xx it got)
//   or nothing answered at all (503).
// - not_found: missing, or not visible to the viewer; the two are never
//   told apart (ADR 0004).
// - not_a_member: a route for Members, from an Account with no Church.
// - not_team_member: posting to a Team the viewer can see but isn't in,
//   such as a Church Admin's view of another Team.
// - prayer_request_archived: a requester's change to their own Archived
//   Prayer Request, which is read-only until un-archived.
// - cannot_pray_own_request: a requester's Prayed Mark on their own request.
// - cannot_block: a Block on yourself, or on anyone who isn't a Member of
//   your Church (an unknown id included, so ids can't be probed).
// - not_church_admin: a Church Admin's action (a Weekly Summary, the
//   Members list, removal, the rejoin bars, Church settings) by a Member.
// - cannot_remove_church_admin: a Church Admin may remove only Members who
//   aren't Church Admins, from the Church or a Team; the Platform Admin
//   removes the role (#36).
// - retention_change_needs_confirmation: a shorter retention period would
//   delete Archived Prayer Requests within a day (#35): resend with
//   `confirmedDeletionCount` equal to the problem's `deletionCount`.
// - incorrect_password: deleting your Account with the wrong password;
//   nothing changes.
// - cannot_remove_from_last_team: a Member belongs to one or more Teams;
//   remove them from the Church instead.
// Joining a Church (#43); the accept page branches on these:
// - already_a_member: an Email Invite to a Member of the same Church.
// - already_in_another_church: one Church per Member; the invite stays
//   pending.
// - rejoin_barred: the address was removed and barred (#23): joining, or
//   sending it an Email Invite, until a Church Admin lifts the bar.
// - platform_admin_cannot_join: the Platform Admin is in no Church (#36).
// - invite_already_pending: offer resend instead.
// - invite_limit_reached: a sender's daily sends and resends.
// - invite_expired, invite_used, invite_cancelled, invite_superseded (a
//   newer email was sent), invite_not_found: the link no longer works.
// - invite_for_another_account: signed in as someone else.
// - account_exists_sign_in: sign in to accept instead.
// - terms_not_accepted: agree to the terms of use first.
// - rate_limited: too many requests from this address; try later.
// - not_ready: GET /api/health/ready while the database doesn't answer or
//   the job runner isn't running (#34). Only deploy.sh reads it.
export const problemStatuses = {
  validation_failed: [400, 413, 414, 415],
  invalid_cursor: [400],
  invalid_app_version: [400],
  upgrade_required: [426],
  not_found: [404],
  internal_error: [500, 502, 503, 504],
  unauthenticated: [401],
  not_a_member: [403],
  not_team_member: [403],
  prayer_request_archived: [409],
  cannot_block: [422],
  cannot_pray_own_request: [422],
  not_church_admin: [403],
  cannot_remove_church_admin: [403],
  cannot_remove_from_last_team: [409],
  retention_change_needs_confirmation: [409],
  incorrect_password: [403],
  already_a_member: [409],
  already_in_another_church: [409],
  rejoin_barred: [403],
  platform_admin_cannot_join: [403],
  invite_already_pending: [409],
  invite_limit_reached: [429],
  invite_expired: [410],
  invite_used: [410],
  invite_cancelled: [410],
  invite_superseded: [410],
  invite_not_found: [404],
  invite_for_another_account: [403],
  account_exists_sign_in: [409],
  terms_not_accepted: [422],
  rate_limited: [429],
  not_ready: [503],
} as const;

export type ProblemCode = keyof typeof problemStatuses;
export const problemCodes = Object.keys(problemStatuses) as [ProblemCode, ...ProblemCode[]];
export const ProblemCode = z.enum(problemCodes);

// The statuses `code` may be sent with.
export type ProblemStatus<Code extends ProblemCode> = (typeof problemStatuses)[Code][number];

export function isProblemStatus<Code extends ProblemCode>(code: Code, status: number): status is ProblemStatus<Code> {
  return (problemStatuses[code] as readonly number[]).includes(status);
}
