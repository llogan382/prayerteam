// The fixture builder (#33): one call makes a Church with its Teams and
// Members, each Member with a real Account made through Create Account
// (#32). Vitest helpers, the seed and Playwright's test-only fixture routes
// share it. There is no joining flow yet; this stands in for one.
import type { Database } from "@prayerteam/db";
import { createFixtures, type PrayerRequestFixture } from "@prayerteam/db/fixtures";
import { randomUUID } from "node:crypto";
import type { Accounts } from "./auth/accounts.ts";

export interface MemberSpec {
  displayName?: string;
  // Team names. Default: the Church's default Team only.
  teams?: readonly string[];
  churchAdmin?: boolean;
  // Default: a unique address.
  email?: string;
  // Default: fixturePassword.
  password?: string;
}

export interface ChurchSpec {
  name?: string;
  defaultTeam?: string;
  // Other Teams, by name.
  teams?: readonly string[];
  // By a key the caller picks, such as "ann".
  members?: Record<string, MemberSpec>;
}

export interface BuiltMember {
  id: string;
  accountId: string;
  email: string;
  password: string;
  displayName: string;
}

export interface BuiltChurch {
  id: string;
  name: string;
  // Every Team's id by name, the default Team's included.
  teams: Record<string, string>;
  defaultTeam: string;
  members: Record<string, BuiltMember>;
}

const fixturePassword = "correct horse battery";

export function createFixtureBuilder(db: Database, accounts: Accounts) {
  const fixtures = createFixtures(db);

  async function account(input: { email?: string; displayName?: string; password?: string } = {}) {
    const password = input.password ?? fixturePassword;
    const created = await accounts.create({
      email: input.email ?? `account-${randomUUID()}@example.org`,
      password,
      displayName: input.displayName ?? "Ann Example",
    });
    return { ...created, password };
  }

  function teamIds(church: { teams: Record<string, string> }, names: readonly string[]): string[] {
    return names.map((name) => {
      const id = church.teams[name];
      if (!id) throw new Error(`No Team named ${JSON.stringify(name)}`);
      return id;
    });
  }

  return {
    // An Account with no Church: not a Member (GLOSSARY.md).
    account,

    async church(spec: ChurchSpec = {}): Promise<BuiltChurch> {
      const defaultTeam = spec.defaultTeam ?? "Everyone";
      // Accounts first, so a taken email (a seed run twice) fails before
      // anything else is written.
      const accountsByKey: Record<string, Awaited<ReturnType<typeof account>>> = {};
      for (const [key, memberSpec] of Object.entries(spec.members ?? {})) {
        accountsByKey[key] = await account({
          displayName: memberSpec.displayName ?? key[0]!.toUpperCase() + key.slice(1),
          ...(memberSpec.email && { email: memberSpec.email }),
          ...(memberSpec.password && { password: memberSpec.password }),
        });
      }
      const church = await fixtures.createChurch({
        name: spec.name ?? "Grace Fellowship",
        defaultTeam,
        teams: spec.teams ?? [],
      });
      const members: Record<string, BuiltMember> = {};
      for (const [key, memberSpec] of Object.entries(spec.members ?? {})) {
        const created = accountsByKey[key]!;
        const { id } = await fixtures.addMember({
          accountId: created.id,
          churchId: church.id,
          teamIds: teamIds(church, memberSpec.teams ?? [defaultTeam]),
          isChurchAdmin: memberSpec.churchAdmin ?? false,
        });
        members[key] = {
          id,
          accountId: created.id,
          email: created.email,
          password: created.password,
          displayName: created.displayName,
        };
      }
      return { ...church, defaultTeam, members };
    },

    // Replaces a Member's Teams, by name.
    setTeams: (church: BuiltChurch, memberId: string, names: readonly string[]) =>
      fixtures.setTeams(memberId, teamIds(church, names)),

    setChurchAdmin: fixtures.setChurchAdmin,

    prayerRequest: (input: PrayerRequestFixture) => fixtures.addPrayerRequest(input),
  };
}
