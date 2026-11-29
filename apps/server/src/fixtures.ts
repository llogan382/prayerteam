// The fixture builder (#33): one call makes a Church with its Teams and
// Members, each Member with a real Account made through Create Account
// (#32). Vitest helpers, the seed and Playwright's test-only fixture routes
// share it. There is no joining flow yet; this stands in for one.
import type { Database } from "@prayerteam/db";
import { createFixtures, type PrayerRequestFixture } from "@prayerteam/db/fixtures";
import { randomUUID } from "node:crypto";
import type { Accounts } from "./auth/accounts.ts";
import { type BuiltChurch, buildChurch, type ChurchSpec, type CreateFixtureAccount, teamIds } from "./fixture-church.ts";

const fixturePassword = "correct horse battery";

export function createFixtureBuilder(db: Database, accounts: Accounts) {
  const fixtures = createFixtures(db);

  const account: CreateFixtureAccount = async (input = {}) => {
    const password = input.password ?? fixturePassword;
    const created = await accounts.create({
      email: input.email ?? `account-${randomUUID()}@example.org`,
      password,
      displayName: input.displayName ?? "Ann Example",
    });
    return { ...created, password };
  };

  return {
    // An Account with no Church: not a Member (GLOSSARY.md).
    account,

    church: (spec: ChurchSpec = {}) => buildChurch(fixtures, account, spec),

    // Replaces a Member's Teams, by name.
    setTeams: (church: BuiltChurch, memberId: string, names: readonly string[]) =>
      fixtures.setTeams(memberId, teamIds(church, names)),

    setChurchAdmin: fixtures.setChurchAdmin,

    prayerRequest: (input: PrayerRequestFixture) => fixtures.addPrayerRequest(input),
  };
}
