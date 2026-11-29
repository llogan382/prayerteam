// A pending Email Invite written directly, for the fixtures (fixtures.ts):
// tests and the seed skip the email job and keep the raw token.
import { emailInviteLifetimeDays } from "@prayerteam/domain";
import type { Database } from "./database.ts";
import { emailInvite } from "./schema/email-invite.ts";

export interface EmailInviteFixture {
  churchId: string;
  // Normalised already.
  email: string;
  tokenHash: string;
  senderMemberId?: string | null;
  carriesChurchAdmin?: boolean;
  sentAt?: Date;
}

export async function addEmailInvite(db: Database, input: EmailInviteFixture) {
  const sentAt = input.sentAt ?? new Date();
  const [created] = await db
    .insert(emailInvite)
    .values({
      churchId: input.churchId,
      email: input.email,
      tokenHash: input.tokenHash,
      senderMemberId: input.senderMemberId ?? null,
      carriesChurchAdmin: input.carriesChurchAdmin ?? false,
      sentAt,
      expiresAt: new Date(sentAt.getTime() + emailInviteLifetimeDays * 24 * 60 * 60 * 1000),
    })
    .returning({ id: emailInvite.id });
  return { id: created!.id };
}
