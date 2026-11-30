// The public entry: queries for routes with no viewer (ADR 0004). An
// Email Invite's token holder owns the invited address, so the token, not
// a viewer, scopes what they see and change: only that one invite, and
// joining through it (#43). Per-address rate limits count here too. Team
// data stays behind the viewer-scoped queries in ./index.ts.
export { findEmailInvite, type EmailInviteLookup, type UsableEmailInvite } from "./queries/email-invite-tokens.ts";
export {
  acceptEmailInvite,
  inviteRefusals,
  type AcceptedInvite,
  type AcceptRefusal,
  type Accepter,
} from "./queries/email-invite-accept.ts";
export { countRequest } from "./queries/rate-limit.ts";
// The Platform Admin is in no Church, so has no viewer to scope by (#36).
export { sendChurchAdminInvite } from "./queries/email-invites.ts";
