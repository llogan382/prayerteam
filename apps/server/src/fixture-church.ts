// A whole Church for the fixture builder (fixtures.ts): its Teams and its
// Members, each with an Account.
import type { Fixtures } from "@prayerteam/db/fixtures";
import type { Account } from "@prayerteam/domain";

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
  // An IANA zone. Default: UTC.
  timeZone?: string;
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

export type CreateFixtureAccount = (
  input?: Pick<MemberSpec, "email" | "displayName" | "password">,
) => Promise<Account & { password: string }>;

export function teamIds(church: { teams: Record<string, string> }, names: readonly string[]): string[] {
  return names.map((name) => {
    const id = church.teams[name];
    if (!id) throw new Error(`No Team named ${JSON.stringify(name)}`);
    return id;
  });
}

// Accounts first, so a taken email (a seed run twice) fails before anything
// else is written.
async function memberAccounts(account: CreateFixtureAccount, members: Record<string, MemberSpec>) {
  const byKey: Record<string, Account & { password: string }> = {};
  for (const [key, { displayName, email, password }] of Object.entries(members)) {
    byKey[key] = await account({
      displayName: displayName ?? key.charAt(0).toUpperCase() + key.slice(1),
      ...(email && { email }),
      ...(password && { password }),
    });
  }
  return byKey;
}

export async function buildChurch(
  fixtures: Fixtures,
  account: CreateFixtureAccount,
  spec: ChurchSpec,
): Promise<BuiltChurch> {
  const defaultTeam = spec.defaultTeam ?? "Everyone";
  const specs = spec.members ?? {};
  const accounts = await memberAccounts(account, specs);
  const church = await fixtures.createChurch({
    name: spec.name ?? "Grace Fellowship",
    defaultTeam,
    teams: spec.teams ?? [],
    ...(spec.timeZone && { timeZone: spec.timeZone }),
  });
  const members: Record<string, BuiltMember> = {};
  for (const [key, memberSpec] of Object.entries(specs)) {
    const built = accounts[key];
    if (!built) throw new Error(`No Account for ${key}`);
    const { id: accountId, email, password, displayName } = built;
    const { id } = await fixtures.addMember({
      accountId,
      churchId: church.id,
      teamIds: teamIds(church, memberSpec.teams ?? [defaultTeam]),
      isChurchAdmin: memberSpec.churchAdmin ?? false,
    });
    members[key] = { id, accountId, email, password, displayName };
  }
  return { ...church, defaultTeam, members };
}
