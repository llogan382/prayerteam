// Blocks through the viewer (#33, #20). A Block hides the blocked Member's
// content from the blocker only, silently. Both are in the same Church.
import type { BlockedMember } from "@prayerteam/domain";
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { block } from "../schema/block.ts";
import { member } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";

// List my Blocks.
export async function listBlocks(db: Database, viewer: MemberViewer): Promise<BlockedMember[]> {
  return db
    .select({ id: member.id, displayName: account.name })
    .from(block)
    .innerJoin(member, and(eq(member.id, block.blockedMemberId), eq(member.churchId, viewer.member.churchId)))
    .innerJoin(account, eq(account.id, member.accountId))
    .where(eq(block.blockerMemberId, viewer.member.id))
    .orderBy(asc(account.name), asc(member.id));
}

// Another Member of the viewer's Church who hasn't left (ADR 0010): the
// only kind that can be Blocked.
function blockable(viewer: MemberViewer, memberId: string) {
  return and(
    eq(member.id, memberId),
    eq(member.churchId, viewer.member.churchId),
    ne(member.id, viewer.member.id),
    isNotNull(member.accountId),
  );
}

// Block: an existing Block is a no-op. Yourself, a Member of another Church
// and an id that matches no one are all cannot_block, alike.
export async function blockMember(
  db: Database,
  viewer: MemberViewer,
  memberId: string,
): Promise<Written<void, "cannot_block">> {
  const inserted = await db
    .insert(block)
    .select(
      db
        .select({ blockerMemberId: sql`${viewer.member.id}::uuid`.as("blocker_member_id"), blockedMemberId: member.id })
        .from(member)
        .where(blockable(viewer, memberId)),
    )
    .onConflictDoNothing()
    .returning({ id: block.blockedMemberId });
  if (inserted.length > 0) return { ok: true, value: undefined };
  // Zero rows: already Blocked, or not someone who can be.
  const [existing] = await db.select({ id: member.id }).from(member).where(blockable(viewer, memberId));
  return existing ? { ok: true, value: undefined } : refused("cannot_block");
}

// Unblock: only the viewer's own Block; a missing one is not_found.
export async function unblockMember(db: Database, viewer: MemberViewer, memberId: string): Promise<Written<void>> {
  const deleted = await db
    .delete(block)
    .where(and(eq(block.blockerMemberId, viewer.member.id), eq(block.blockedMemberId, memberId)))
    .returning({ id: block.blockedMemberId });
  return deleted.length > 0 ? { ok: true, value: undefined } : refused("not_found");
}
