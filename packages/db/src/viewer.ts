// The viewer (ADR 0004): who is asking, loaded fresh on every authenticated
// request and passed as the first argument to every viewer-scoped query.
import type { Account } from "@prayerteam/domain";
import { eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./database.ts";
import { account as accountTable } from "./schema/auth.ts";
import { block } from "./schema/block.ts";
import { church, member, team, teamMembership } from "./schema/church.ts";

export interface ViewerMember {
  id: string;
  churchId: string;
  churchName: string;
  isChurchAdmin: boolean;
  // The Teams the Member belongs to. A Church Admin sees every Team in the
  // Church, but posts only in these.
  teamIds: readonly string[];
  // The Members whose content this Member has hidden from themselves.
  blockedMemberIds: readonly string[];
}

export interface Viewer {
  account: Account;
  // Null for an Account with no Church (GLOSSARY.md).
  member: ViewerMember | null;
}

// A viewer known to be a Member: what every query over Team data takes.
export type MemberViewer = Viewer & { member: ViewerMember };

// What a viewer's Member is, from a `member` row joined to its Church.
const memberColumns = {
  id: member.id,
  churchId: member.churchId,
  churchName: church.name,
  isChurchAdmin: member.isChurchAdmin,
  // Only Teams in the Member's own Church, whatever the rows say.
  teamIds: sql<string[]>`coalesce((
    select array_agg(${teamMembership.teamId}) from ${teamMembership}
    join ${team} on ${team.id} = ${teamMembership.teamId} and ${team.churchId} = ${member.churchId}
    where ${teamMembership.memberId} = ${member.id}
  ), '{}')`,
  blockedMemberIds: sql<string[]>`coalesce((
    select array_agg(${block.blockedMemberId}) from ${block} where ${block.blockerMemberId} = ${member.id}
  ), '{}')`,
};

// One round trip. No cache, so a change to Teams, the Church Admin role or
// Blocks applies on the very next request (#33).
export async function loadViewer(db: Database, account: Account): Promise<Viewer> {
  const [row] = await db
    .select(memberColumns)
    .from(member)
    .innerJoin(church, eq(church.id, member.churchId))
    .where(eq(member.accountId, account.id));
  return { account, member: row ?? null };
}

// Background jobs only (#22): the viewer each current Member would be, so
// who is notified follows the same viewer-scoped rules as the API. A
// departed row has no Account, so it is never one.
export async function loadMemberViewers(db: Database, memberIds: readonly string[]): Promise<MemberViewer[]> {
  if (memberIds.length === 0) return [];
  const rows = await db
    .select({
      ...memberColumns,
      account: { id: accountTable.id, email: accountTable.email, displayName: accountTable.name },
    })
    .from(member)
    .innerJoin(church, eq(church.id, member.churchId))
    .innerJoin(accountTable, eq(accountTable.id, member.accountId))
    .where(inArray(member.id, [...memberIds]));
  return rows.map(({ account, ...viewerMember }) => ({ account, member: viewerMember }));
}
