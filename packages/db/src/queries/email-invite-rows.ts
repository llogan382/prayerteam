// What the Email Invite queries share: the daily limit and the inviter's
// name.
import { and, count, eq, gt, sql } from "drizzle-orm";
import type { Transaction } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { emailInvite, emailInviteSend } from "../schema/email-invite.ts";
import type { MemberViewer } from "../viewer.ts";
import { one } from "./expect.ts";

const day = 24 * 60 * 60 * 1000;

export interface SendLimits {
  now: Date;
  dailyLimit: number;
}

// Whether the viewer has used up today's sends and resends.
export async function overDailyLimit(tx: Transaction, viewer: MemberViewer, { now, dailyLimit }: SendLimits) {
  const since = new Date(now.getTime() - day);
  const row = one(
    await tx
      .select({ sends: count() })
      .from(emailInviteSend)
      .where(and(eq(emailInviteSend.senderMemberId, viewer.member.id), gt(emailInviteSend.requestedAt, since))),
  );
  return row.sends >= dailyLimit;
}

// The display name of the Member who sent an invite, as a column; null for
// the Platform Admin's, or once the sender has left.
export const inviterName = sql<string | null>`(
  select ${account.name} from ${member} join ${account} on ${account.id} = ${member.accountId}
  where ${member.id} = ${emailInvite.senderMemberId}
)`;
