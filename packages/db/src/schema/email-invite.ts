// Email Invites (#43): a personal, single-use link to join a Church. Only
// a hash of each token is stored; the raw token exists in the email alone.
import { sql } from "drizzle-orm";
import { boolean, index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { account } from "./auth.ts";
import { church, member } from "./church.ts";
import { createdAt, id, timestamptz } from "./columns.ts";

// Expired is derived from expires_at, never stored.
export const emailInviteStatus = pgEnum("email_invite_status", ["pending", "accepted", "cancelled"]);

export const emailInvite = pgTable(
  "email_invite",
  {
    id: id(),
    churchId: uuid("church_id")
      .notNull()
      .references(() => church.id, { onDelete: "cascade" }),
    // Normalised: trimmed and lowercased (#32).
    email: text("email").notNull(),
    carriesChurchAdmin: boolean("carries_church_admin").notNull().default(false),
    // The Church Admin who sent it. Null for the Platform Admin's
    // role-carrying invites (#36), which the email signs as Prayer Team.
    senderMemberId: uuid("sender_member_id").references(() => member.id, { onDelete: "set null" }),
    // SHA-256 of the newest token; null until the first email goes out.
    tokenHash: text("token_hash").unique(),
    // When the newest email was sent; the invite works for 14 days from it.
    sentAt: timestamptz("sent_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    status: emailInviteStatus("status").notNull().default("pending"),
    acceptedAt: timestamptz("accepted_at"),
    acceptedAccountId: uuid("accepted_account_id").references(() => account.id, { onDelete: "set null" }),
    cancelledAt: timestamptz("cancelled_at"),
    createdAt: createdAt(),
  },
  (table) => [
    // One pending invite per address per Church.
    uniqueIndex("email_invite_one_pending")
      .on(table.churchId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index("email_invite_church_created_idx").on(table.churchId, table.createdAt.desc(), table.id.desc()),
  ],
);

// Tokens a resend replaced, so their links can say "a newer invite was
// sent" rather than "not valid".
export const emailInviteSupersededToken = pgTable("email_invite_superseded_token", {
  tokenHash: text("token_hash").primaryKey(),
  inviteId: uuid("invite_id")
    .notNull()
    .references(() => emailInvite.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

// Every send and resend a Church Admin asked for: the daily limit counts
// these (#43).
export const emailInviteSend = pgTable(
  "email_invite_send",
  {
    id: id(),
    inviteId: uuid("invite_id")
      .notNull()
      .references(() => emailInvite.id, { onDelete: "cascade" }),
    senderMemberId: uuid("sender_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    requestedAt: timestamptz("requested_at").notNull(),
  },
  (table) => [index("email_invite_send_sender_idx").on(table.senderMemberId, table.requestedAt)],
);
