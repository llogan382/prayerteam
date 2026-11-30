// Delete my Account (#23, ADR 0006): immediate, in one transaction. Their
// Member, if any, makes the Church-scope exit (member-exit.ts); with
// deleteContent, what they wrote is deleted outright first. Then the
// Account row goes, and with it its sessions and password (cascades), so
// every device is signed out and the email can be invited again.
import { and, eq, ne } from "drizzle-orm";
import type { Database, Transaction } from "../database.ts";
import { account, verification } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { emailInvite } from "../schema/email-invite.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { Viewer } from "../viewer.ts";
import { departChurch } from "./member-exit.ts";

// Their Prayer Requests, with the Updates, Comments and Prayed Marks on
// them (cascades), the ones for a Submitter included; and their Comments
// and Updates on everyone else's.
async function deleteContentOf(tx: Transaction, memberId: string) {
  await tx.delete(prayerRequest).where(eq(prayerRequest.requesterMemberId, memberId));
  await tx.delete(comment).where(eq(comment.authorMemberId, memberId));
  await tx.delete(prayerRequestUpdate).where(eq(prayerRequestUpdate.authorMemberId, memberId));
}

export async function deleteAccount(db: Database, viewer: Viewer, options: { deleteContent: boolean }): Promise<void> {
  await db.transaction(async (tx) => {
    // Locks the row, so a concurrent join or second deletion waits.
    const [row] = await tx
      .select({ id: account.id, email: account.email })
      .from(account)
      .where(eq(account.id, viewer.account.id))
      .for("update");
    if (!row) return;
    const [current] = await tx.select({ id: member.id }).from(member).where(eq(member.accountId, row.id)).for("update");
    if (current) {
      if (options.deleteContent) await deleteContentOf(tx, current.id);
      await departChurch(tx, current.id);
    }
    // The email is erased: past invites to it go. A pending one stays, so
    // they can be invited back.
    await tx.delete(emailInvite).where(and(eq(emailInvite.email, row.email), ne(emailInvite.status, "pending")));
    // Better Auth's password reset tokens hold the Account id.
    await tx.delete(verification).where(eq(verification.value, row.id));
    await tx.delete(account).where(eq(account.id, row.id));
  });
}
