// A pending Email Invite written directly, for the fixtures (fixtures.ts):
// tests and the seed skip the email job and keep the raw token.
import { emailInviteExpiry } from "@prayerteam/domain";
import type { Database } from "./database.ts";
import { emailInvite } from "./schema/email-invite.ts";
import { one } from "./queries/expect.ts";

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
  const created = one(
    await db
      .insert(emailInvite)
      .values({
        churchId: input.churchId,
        email: input.email,
        tokenHash: input.tokenHash,
        senderMemberId: input.senderMemberId ?? null,
        carriesChurchAdmin: input.carriesChurchAdmin ?? false,
        sentAt,
        expiresAt: emailInviteExpiry(sentAt),
      })
      .returning({ id: emailInvite.id }),
  );
  return { id: created.id };
}
