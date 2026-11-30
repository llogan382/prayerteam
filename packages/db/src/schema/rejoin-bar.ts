// The rejoin bar (#23): a Church Admin's removal keeps the person's email
// out of that Church until a Church Admin lifts it. Joining by Email
// Invite (and the Invite Link, once built) and sending an Email Invite to
// the address are refused while it stands. It holds the email alone: the
// removed Member's name went with their Account link (ADR 0010).
import { pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { church, member } from "./church.ts";
import { createdAt, id, timestamptz } from "./columns.ts";

export const rejoinBar = pgTable(
  "rejoin_bar",
  {
    id: id(),
    churchId: uuid("church_id")
      .notNull()
      .references(() => church.id, { onDelete: "cascade" }),
    // Normalised: trimmed and lowercased (#32).
    email: text("email").notNull(),
    // The Church Admin who removed them; their row stays if they leave
    // (ADR 0010), so the list shows Former member.
    removedByMemberId: uuid("removed_by_member_id").references(() => member.id, { onDelete: "set null" }),
    removedAt: timestamptz("removed_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("rejoin_bar_church_email").on(table.churchId, table.email)],
);
