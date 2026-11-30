// A Church Admin's view of the pending Email Invites, and Cancel (#43).
import type { EmailInviteSummary } from "@prayerteam/domain";
import { and, desc, eq, exists, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { emailInvite } from "../schema/email-invite.ts";
import type { MemberViewer } from "../viewer.ts";
import { asChurchAdmin } from "./email-invite-rows.ts";
import { refused, type Written } from "./outcome.ts";
import { allOf } from "./expect.ts";

// Where a page of invites starts: after this one, newest first.
export interface InvitePosition {
  createdAt: string;
  id: string;
}

const sender = alias(member, "sender");
const senderAccount = alias(account, "sender_account");

// Pending invites in the viewer's Church, only while they are its Church
// Admin.
function pendingInViewersChurch(db: Database, viewer: MemberViewer) {
  const isAdmin = db.select({ id: member.id }).from(member).where(asChurchAdmin(viewer));
  return allOf(eq(emailInvite.churchId, viewer.member.churchId), eq(emailInvite.status, "pending"), exists(isAdmin));
}

// Every Church Admin's pending invites, so two don't invite one person.
// Null, as not_found, for a viewer who isn't a Church Admin.
export async function listEmailInvites(
  db: Database,
  viewer: MemberViewer,
  now: Date,
  after: InvitePosition | undefined,
  limit: number,
): Promise<(EmailInviteSummary & { position: InvitePosition })[] | null> {
  const [admin] = await db.select({ id: member.id }).from(member).where(asChurchAdmin(viewer));
  if (!admin) return null;
  const position = sql<string>`${emailInvite.createdAt}::text`;
  const afterPosition = after
    ? or(
        lt(emailInvite.createdAt, sql`${after.createdAt}::timestamptz`),
        and(eq(emailInvite.createdAt, sql`${after.createdAt}::timestamptz`), lt(emailInvite.id, after.id)),
      )
    : undefined;
  const rows = await db
    .select({
      id: emailInvite.id,
      email: emailInvite.email,
      senderName: senderAccount.name,
      sentAt: emailInvite.sentAt,
      expiresAt: emailInvite.expiresAt,
      position,
    })
    .from(emailInvite)
    .leftJoin(sender, eq(sender.id, emailInvite.senderMemberId))
    .leftJoin(senderAccount, eq(senderAccount.id, sender.accountId))
    .where(and(pendingInViewersChurch(db, viewer), afterPosition))
    .orderBy(desc(emailInvite.createdAt), desc(emailInvite.id))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    sentBy: row.senderName === null ? null : { displayName: row.senderName },
    sentAt: row.sentAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    isExpired: row.expiresAt <= now,
    position: { createdAt: row.position, id: row.id },
  }));
}

// Cancel: a pending invite in the viewer's Church; its link then says so.
export async function cancelEmailInvite(
  db: Database,
  viewer: MemberViewer,
  inviteId: string,
  now: Date,
): Promise<Written<void>> {
  const updated = await db
    .update(emailInvite)
    .set({ status: "cancelled", cancelledAt: now })
    .where(and(eq(emailInvite.id, inviteId), pendingInViewersChurch(db, viewer)))
    .returning({ id: emailInvite.id });
  return updated.length > 0 ? { ok: true, value: undefined } : refused("not_found");
}
