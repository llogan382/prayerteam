// Accepting an Email Invite (#43): every rule in one transaction. The
// invite row is locked first, so a double click or a race can't make two
// Members or use an invite twice.
import type { Transaction } from "../database.ts";
import { type EmailInviteLookup, findEmailInvite, markEmailInviteAccepted } from "./email-invite-tokens.ts";
import { joinChurch, type JoinRefusal, membershipIn } from "./join.ts";
import { refused, type Written } from "./outcome.ts";

// The code for each state a token's invite can be in, other than usable.
export const inviteRefusals = {
  expired: "invite_expired",
  accepted: "invite_used",
  cancelled: "invite_cancelled",
  superseded: "invite_superseded",
  not_found: "invite_not_found",
} as const satisfies Record<Exclude<EmailInviteLookup["status"], "pending">, string>;

export type AcceptRefusal =
  | JoinRefusal
  | (typeof inviteRefusals)[keyof typeof inviteRefusals]
  | "invite_for_another_account"
  | "account_exists_sign_in";

export interface AcceptedInvite {
  email: string;
  church: { id: string; name: string };
  defaultTeamId: string;
  // The Member this accept made, if it made one (#22).
  newMemberId: string | null;
}

// Who accepts: the signed-in Account, or a new person whose Account is
// created inside this transaction ("taken" when the email already has one).
export type Accepter =
  { account: { id: string; email: string } } | { createAccount: (email: string) => Promise<{ id: string } | "taken"> };

export async function acceptEmailInvite(
  tx: Transaction,
  tokenHash: string,
  now: Date,
  accepter: Accepter,
): Promise<Written<AcceptedInvite, AcceptRefusal>> {
  const lookup = await findEmailInvite(tx, tokenHash, now, { lock: true });
  // Already accepted by this Account, which is still a Member there: a
  // repeat does no harm. A used invite never makes another Member.
  if (lookup.status === "accepted" && "account" in accepter && lookup.acceptedAccountId === accepter.account.id) {
    const current = await membershipIn(tx, accepter.account.id, lookup.churchId);
    if (!current) return refused("invite_used");
    return {
      ok: true,
      value: {
        email: accepter.account.email,
        church: { id: lookup.churchId, name: lookup.churchName },
        defaultTeamId: current.defaultTeamId,
        newMemberId: null,
      },
    };
  }
  if (lookup.status !== "pending") return refused(inviteRefusals[lookup.status]);
  const { invite } = lookup;

  let accountId: string;
  if ("account" in accepter) {
    if (accepter.account.email !== invite.email) return refused("invite_for_another_account");
    accountId = accepter.account.id;
  } else {
    const created = await accepter.createAccount(invite.email);
    if (created === "taken") return refused("account_exists_sign_in");
    accountId = created.id;
  }
  const joined = await joinChurch(tx, {
    accountId,
    churchId: invite.churchId,
    asChurchAdmin: invite.carriesChurchAdmin,
  });
  if (!joined.ok) return joined;
  await markEmailInviteAccepted(tx, invite.id, accountId, now);
  return {
    ok: true,
    value: {
      email: invite.email,
      church: { id: invite.churchId, name: invite.churchName },
      defaultTeamId: joined.value.defaultTeamId,
      newMemberId: joined.value.isNew ? joined.value.memberId : null,
    },
  };
}
