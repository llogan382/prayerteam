import { z } from "zod";
import { Page } from "./pagination.ts";
import { minPasswordLength } from "./password.ts";

// Email Invites (#43). An invite works for 14 days from its newest email.
const emailInviteLifetimeDays = 14;

// When an invite whose newest email went out at `sentAt` stops working.
export function emailInviteExpiry(sentAt: Date): Date {
  return new Date(sentAt.getTime() + emailInviteLifetimeDays * 24 * 60 * 60 * 1000);
}

// The terms of use version a new Account agrees to. Bump it when the terms
// change; the Account records the version and when (#43).
export const termsVersion = "2026-11-29";

// The send-email-invite job's payload (#34): the invite's id, never its
// token, which the job mints.
export const SendEmailInviteJobPayload = z.object({ inviteId: z.uuid() });

// POST /api/church/email-invites. The server trims and lowercases it.
export const NewEmailInvite = z.object({ email: z.email().max(254) });
export type NewEmailInvite = z.infer<typeof NewEmailInvite>;

// A pending invite in a Church Admin's list: expired ones too, so they can
// be resent.
export const EmailInviteSummary = z.object({
  id: z.uuid(),
  email: z.string(),
  // Null for one the Platform Admin sent, or whose sender has left.
  sentBy: z.object({ displayName: z.string() }).nullable(),
  sentAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
  isExpired: z.boolean(),
});
export type EmailInviteSummary = z.infer<typeof EmailInviteSummary>;
export const EmailInvitePage = Page(EmailInviteSummary);
export type EmailInvitePage = z.infer<typeof EmailInvitePage>;

// GET /api/email-invites/by-token/{token}: only what the invited person
// needs. `accountExists` is for the token holder, who owns the address.
export const EmailInviteView = z.object({
  church: z.object({ name: z.string() }),
  // "Prayer Team" for one the Platform Admin sent.
  inviterName: z.string(),
  email: z.string(),
  carriesChurchAdmin: z.boolean(),
  accountExists: z.boolean(),
});
export type EmailInviteView = z.infer<typeof EmailInviteView>;

// A display name: what other Members see on everything you post.
export const DisplayName = z.string().trim().min(1).max(60);

// POST /api/email-invites/by-token/{token}/accept-new: a new person. The
// email comes from the invite.
export const AcceptNewEmailInvite = z.object({
  displayName: DisplayName,
  password: z.string().min(minPasswordLength).max(128),
  agreeToTerms: z.boolean(),
});
export type AcceptNewEmailInvite = z.infer<typeof AcceptNewEmailInvite>;

// Either accept: where the new Member lands, their Church's default Team.
export const AcceptedEmailInvite = z.object({
  church: z.object({ id: z.uuid(), name: z.string() }),
  defaultTeamId: z.uuid(),
});
export type AcceptedEmailInvite = z.infer<typeof AcceptedEmailInvite>;
