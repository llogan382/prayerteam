import { productName, type ProblemCode } from "@prayerteam/domain";

// What the invite page says for each refusal (#43). It branches on the
// problem code, never on its text.
const messages: Partial<Record<ProblemCode, string>> = {
  already_in_another_church:
    "You already belong to a Church. Each Member belongs to one Church, so you can't join another.",
  rejoin_barred: "This invite can't be used to join this Church.",
  platform_admin_cannot_join: "This Account can't join a Church.",
  invite_expired: "This invite has expired. Ask the Church for a new one.",
  invite_used: "This invite has already been used.",
  invite_cancelled: "This invite was cancelled.",
  invite_superseded: "A newer invite was sent to you. Look for the most recent email.",
  invite_not_found: "This invite link isn't valid.",
  invite_for_another_account: "This invite is for a different email address.",
  account_exists_sign_in: "You already have an Account. Sign in to accept.",
  terms_not_accepted: "Agree to the terms of use to join.",
  rate_limited: "Too many tries. Wait a few minutes, then try again.",
};

export function inviteMessage(code: string | undefined): string {
  return messages[code as ProblemCode] ?? `Couldn't reach ${productName}. Check your connection and try again.`;
}

// Refusals that end the page: nothing on it can be done with the invite.
export const finalRefusals: readonly string[] = [
  "invite_expired",
  "invite_used",
  "invite_cancelled",
  "invite_superseded",
  "invite_not_found",
  "rejoin_barred",
];
