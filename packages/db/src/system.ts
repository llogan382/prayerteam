// The system entry (#34, ADR 0004): Church-wide work outside viewer scope,
// for background jobs only. Request handlers use the viewer-scoped queries
// in ./index.ts and never import this.
import { emailInviteExpiry } from "@prayerteam/domain";
import { and, eq } from "drizzle-orm";
import type { Database } from "./database.ts";
import { church } from "./schema/church.ts";
import { inviterName } from "./queries/email-invite-rows.ts";
import { emailInvite, emailInviteSupersededToken } from "./schema/email-invite.ts";

export { recordNotifications, type PushToSend } from "./queries/notification-fanout.ts";
export { purgeArchivedPrayerRequests, type PurgedChurch } from "./queries/retention-purge.ts";
export { cleanUpNotifications, deletePushTokens, pushTokensOf } from "./queries/notification-upkeep.ts";

export interface EmailInviteToSend {
  email: string;
  churchName: string;
  churchTimeZone: string;
  // Null when the Platform Admin sent it, or the sender has left.
  inviterName: string | null;
  carriesChurchAdmin: boolean;
  expiresAt: Date;
}

// For the send-email-invite job: makes `tokenHash` the invite's only
// working token, moving any earlier one to the superseded list, and
// restarts its 14 days from `now`. Null once the invite is no longer
// pending, so a late job sends nothing.
export async function issueEmailInviteToken(
  db: Database,
  inviteId: string,
  tokenHash: string,
  now: Date,
): Promise<EmailInviteToSend | null> {
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select({
        tokenHash: emailInvite.tokenHash,
        email: emailInvite.email,
        carriesChurchAdmin: emailInvite.carriesChurchAdmin,
        churchName: church.name,
        churchTimeZone: church.timeZone,
        inviterName,
      })
      .from(emailInvite)
      .innerJoin(church, eq(church.id, emailInvite.churchId))
      .where(and(eq(emailInvite.id, inviteId), eq(emailInvite.status, "pending")))
      .for("update", { of: emailInvite });
    if (!invite) return null;
    if (invite.tokenHash) await tx.insert(emailInviteSupersededToken).values({ tokenHash: invite.tokenHash, inviteId });
    const expiresAt = emailInviteExpiry(now);
    await tx.update(emailInvite).set({ tokenHash, sentAt: now, expiresAt }).where(eq(emailInvite.id, inviteId));
    const { tokenHash: _previous, ...rest } = invite;
    return { ...rest, expiresAt };
  });
}
