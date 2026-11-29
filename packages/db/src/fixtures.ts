// Fixtures (#33): writes Churches, Teams, Members and Prayer Requests
// directly, for the server's fixture builder (apps/server/src/fixtures.ts),
// which the seed, Vitest and Playwright's test-only routes share. Never
// imported by request handling: they reach Team data only through the
// viewer-scoped queries (ADR 0004).
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "./database.ts";
import { church, member, prayerRequest, team, teamMembership } from "./schema/church.ts";

export interface PrayerRequestFixture {
  teamId: string;
  // Null for a Former member's request (ADR 0006).
  requesterMemberId: string | null;
  title: string;
  details?: string;
  answeredAt?: Date;
  archivedAt?: Date;
  createdAt?: Date;
}

export function createFixtures(db: Database) {
  // Every Team id must belong to the Church: the same-Church invariant on
  // Team membership (schema/church.ts).
  async function checkTeams(churchId: string, teamIds: readonly string[]) {
    if (teamIds.length === 0) return;
    const found = await db
      .select({ id: team.id })
      .from(team)
      .where(and(eq(team.churchId, churchId), inArray(team.id, [...teamIds])));
    if (found.length !== new Set(teamIds).size) throw new Error("Every Team must be in the Member's Church");
  }

  async function churchOf(memberId: string): Promise<string> {
    const [row] = await db.select({ churchId: member.churchId }).from(member).where(eq(member.id, memberId));
    if (!row) throw new Error(`No Member ${memberId}`);
    return row.churchId;
  }

  return {
    // A Church with its default Team and any other named Teams. `teams`
    // maps every Team's name, the default's included, to its id.
    async createChurch(input: { name: string; timeZone?: string; defaultTeam: string; teams?: readonly string[] }) {
      return db.transaction(async (tx) => {
        const [created] = await tx
          .insert(church)
          .values({ name: input.name, timeZone: input.timeZone ?? "UTC" })
          .returning({ id: church.id });
        const rows = await tx
          .insert(team)
          .values([
            { churchId: created!.id, name: input.defaultTeam, isDefault: true },
            ...(input.teams ?? []).map((name) => ({ churchId: created!.id, name })),
          ])
          .returning({ id: team.id, name: team.name });
        return { id: created!.id, name: input.name, teams: Object.fromEntries(rows.map((row) => [row.name, row.id])) };
      });
    },

    async addMember(input: { accountId: string; churchId: string; teamIds: readonly string[]; isChurchAdmin?: boolean }) {
      await checkTeams(input.churchId, input.teamIds);
      return db.transaction(async (tx) => {
        const [created] = await tx
          .insert(member)
          .values({ accountId: input.accountId, churchId: input.churchId, isChurchAdmin: input.isChurchAdmin ?? false })
          .returning({ id: member.id });
        if (input.teamIds.length > 0) {
          await tx.insert(teamMembership).values(input.teamIds.map((teamId) => ({ memberId: created!.id, teamId })));
        }
        return { id: created!.id };
      });
    },

    // Replaces the Member's Teams.
    async setTeams(memberId: string, teamIds: readonly string[]) {
      await checkTeams(await churchOf(memberId), teamIds);
      await db.transaction(async (tx) => {
        await tx.delete(teamMembership).where(eq(teamMembership.memberId, memberId));
        if (teamIds.length > 0) await tx.insert(teamMembership).values(teamIds.map((teamId) => ({ memberId, teamId })));
      });
    },

    async setChurchAdmin(memberId: string, isChurchAdmin: boolean) {
      await db.update(member).set({ isChurchAdmin }).where(eq(member.id, memberId));
    },

    async addPrayerRequest(input: PrayerRequestFixture) {
      const [created] = await db
        .insert(prayerRequest)
        .values({
          teamId: input.teamId,
          requesterMemberId: input.requesterMemberId,
          title: input.title,
          details: input.details ?? null,
          answeredAt: input.answeredAt ?? null,
          archivedAt: input.archivedAt ?? null,
          ...(input.createdAt && { createdAt: input.createdAt }),
        })
        .returning({ id: prayerRequest.id });
      return { id: created!.id };
    },
  };
}

export type Fixtures = ReturnType<typeof createFixtures>;
