// The fixture builder (#33): one call makes a Church with its Teams and
// Members, each Member with a real Account made through Create Account
// (#32). Vitest helpers, the seed and Playwright's test-only fixture routes
// share it. There is no joining flow yet; this stands in for one.
import type { Database } from "@prayerteam/db";
import {
  type CommentFixture,
  createFixtures,
  type PrayerRequestFixture,
  type UpdateFixture,
} from "@prayerteam/db/fixtures";
import { normaliseEmail } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import type { Accounts } from "./auth/accounts.ts";
import { hashToken, mintToken } from "./email-invites/tokens.ts";
import {
  type BuiltChurch,
  buildChurch,
  type ChurchSpec,
  type CreateFixtureAccount,
  teamIds,
} from "./fixture-church.ts";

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

    setChurchAdmin: (memberId: string, isChurchAdmin: boolean) => fixtures.setChurchAdmin(memberId, isChurchAdmin),

    prayerRequest: (input: PrayerRequestFixture) => fixtures.addPrayerRequest(input),

    comment: (input: CommentFixture) => fixtures.addComment(input),

    update: (input: UpdateFixture) => fixtures.addUpdate(input),

    // A pending Email Invite, without the email job (#43). Returns the raw
    // token its link would carry.
    async emailInvite(
      church: { id: string },
      input: { email: string; carriesChurchAdmin?: boolean; senderMemberId?: string; sentAt?: Date },
    ) {
      const token = mintToken();
      await fixtures.addEmailInvite({
        ...input,
        churchId: church.id,
        email: normaliseEmail(input.email),
        tokenHash: hashToken(token),
      });
      return token;
    },

    removeMember: (memberId: string) => fixtures.removeMember(memberId),
  };
}
