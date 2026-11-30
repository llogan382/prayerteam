// `pnpm db:seed`: local demo data for DATABASE_URL (default: the Compose
// Postgres). Run `pnpm db:migrate` first. Safe to run again: it does nothing
// once the demo Account exists. Later specs extend it into the reviewer
// demo Church (#15). Every text is clearly placeholder (#33).
import { createDatabase, localDatabaseUrl } from "@prayerteam/db";
import { AccountEmailTakenError, createAccounts, offlineAuthConfig } from "./auth/accounts.ts";
import { createFixtureBuilder } from "./fixtures.ts";

const demoPassword = "pray-for-one-another";

const database = createDatabase({ connectionString: process.env.DATABASE_URL ?? localDatabaseUrl("prayerteam") });
const builder = createFixtureBuilder(database.db, createAccounts(database.db, offlineAuthConfig));
const member = (email: string, displayName: string, teams: string[], churchAdmin = false) => ({
  email,
  displayName,
  teams,
  churchAdmin,
  password: demoPassword,
});

try {
  const church = await builder.church({
    name: "Demo Church",
    defaultTeam: "Everyone",
    teams: ["Prayer Partners"],
    members: {
      // The Church Admin, in both Teams.
      sam: member("demo@prayerteam.example", "Sam Demo", ["Everyone", "Prayer Partners"], true),
      alex: member("alex@prayerteam.example", "Alex Sample", ["Everyone", "Prayer Partners"]),
      jordan: member("jordan@prayerteam.example", "Jordan Placeholder", ["Everyone"]),
      casey: member("casey@prayerteam.example", "Casey Example", ["Prayer Partners"]),
    },
  });
  const day = 24 * 60 * 60 * 1000;
  const ago = (days: number) => new Date(Date.now() - days * day);
  const samples = [
    { team: "Everyone", by: "alex", title: "Sample request: a safe journey", days: 0 },
    {
      team: "Everyone",
      by: "jordan",
      title: "Sample request: a new job",
      days: 1,
      details: "Placeholder details for local development.",
    },
    { team: "Everyone", by: "sam", title: "Sample request: our weekend event", days: 2, answered: true },
    { team: "Prayer Partners", by: "casey", title: "Sample request: exams this week", days: 3 },
    { team: "Prayer Partners", by: "alex", title: "Sample request: an old one", days: 40, archived: true },
  ] as const;
  for (const sample of samples) {
    await builder.prayerRequest({
      teamId: church.teams[sample.team]!,
      requesterMemberId: church.members[sample.by]!.id,
      title: sample.title,
      ...("details" in sample && { details: sample.details }),
      createdAt: ago(sample.days),
      ...("answered" in sample && { answeredAt: ago(sample.days) }),
      ...("archived" in sample && { archivedAt: ago(sample.days - 10) }),
    });
  }
  console.log(`Created Demo Church. Sign in as any of these (password: ${demoPassword}):`);
  for (const { email, displayName } of Object.values(church.members)) console.log(`  ${email} (${displayName})`);
  // One pending Email Invite (#43), to walk the joining flow locally.
  const token = await builder.emailInvite(church, {
    email: "invited@prayerteam.example",
    senderMemberId: church.members.sam!.id,
  });
  console.log(`Email Invite for invited@prayerteam.example: http://localhost:8081/invite/${token}`);
} catch (error) {
  if (!(error instanceof AccountEmailTakenError)) throw error;
  console.log("Demo Church already exists");
} finally {
  await database.close();
}
