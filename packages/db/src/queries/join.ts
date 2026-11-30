// The join module (#43): the rules every way into a Church shares, Email
// Invite now and Invite Link later. Runs in the caller's transaction.
import { and, eq } from "drizzle-orm";
import type { Transaction } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team, teamMembership } from "../schema/church.ts";
import { refused, type Written } from "./outcome.ts";
import { isBarred } from "./rejoin-bars.ts";
import { one } from "./expect.ts";

export type JoinRefusal = "already_in_another_church" | "rejoin_barred" | "platform_admin_cannot_join";

export interface Joined {
  memberId: string;
  defaultTeamId: string;
  // Whether this join made a new Member, which tells the Church Admins (#22).
  isNew: boolean;
}

async function defaultTeamOf(tx: Transaction, churchId: string): Promise<string> {
  const [row] = await tx
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.churchId, churchId), eq(team.isDefault, true)));
  if (!row) throw new Error(`Church ${churchId} has no default Team`);
  return row.id;
}

// The Account's Member in this Church, if it has one.
export async function membershipIn(tx: Transaction, accountId: string, churchId: string): Promise<Joined | null> {
  const [row] = await tx
    .select({ memberId: member.id })
    .from(member)
    .where(and(eq(member.accountId, accountId), eq(member.churchId, churchId)));
  return row ? { memberId: row.memberId, defaultTeamId: await defaultTeamOf(tx, churchId), isNew: false } : null;
}

// Join: the Account becomes a Member of the Church in its default Team, or,
// already a Member there, stays one, promoted when `asChurchAdmin`, with
// its Teams unchanged. The eligibility checks run first:
// - one Church per Member: a Member elsewhere is already_in_another_church
// - rejoin_barred: a Church Admin removed this Account's email (#23)
// - platform_admin_cannot_join: #36 adds the Platform Admin check here
export async function joinChurch(
  tx: Transaction,
  input: { accountId: string; churchId: string; asChurchAdmin: boolean },
): Promise<Written<Joined, JoinRefusal>> {
  const defaultTeamId = await defaultTeamOf(tx, input.churchId);
  const [current] = await tx
    .select({ id: member.id, churchId: member.churchId })
    .from(member)
    .where(eq(member.accountId, input.accountId))
    .for("update");
  if (current && current.churchId !== input.churchId) return refused("already_in_another_church");
  if (current) {
    if (input.asChurchAdmin) await tx.update(member).set({ isChurchAdmin: true }).where(eq(member.id, current.id));
    return { ok: true, value: { memberId: current.id, defaultTeamId, isNew: false } };
  }
  const joiner = one(await tx.select({ email: account.email }).from(account).where(eq(account.id, input.accountId)));
  if (await isBarred(tx, input.churchId, joiner.email)) return refused("rejoin_barred");
  const created = one(
    await tx
      .insert(member)
      .values({ accountId: input.accountId, churchId: input.churchId, isChurchAdmin: input.asChurchAdmin })
      .returning({ id: member.id }),
  );
  await tx.insert(teamMembership).values({ memberId: created.id, teamId: defaultTeamId });
  return { ok: true, value: { memberId: created.id, defaultTeamId, isNew: true } };
}
