import type { MeResponse } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { me, origin, sentEmails, sessionCookie, testApp } from "./app.ts";
import { newestToken, viewInvite } from "./invites.ts";
import { testChurch } from "./members.ts";

// Role-carrying invites, sent through the invite module as #36 will call
// it, and emailed by the job like any other.
async function setUp() {
  const app = await testApp({ jobs: true });
  const church = await testChurch(app, {
    name: "Grace Fellowship",
    teams: ["Youth"],
    members: { ann: { teams: ["Youth"] } },
  });
  const appoint = async (email: string) => {
    await app.inviteChurchAdmin(church.id, email);
    return newestToken(app, email);
  };
  return { app, church, appoint };
}

describe("role-carrying invites", () => {
  test("the email says it makes you a Church Admin, from Prayer Team", async () => {
    const { app, appoint } = await setUp();
    const token = await appoint(`new-${randomUUID()}@example.org`);

    const [email] = sentEmails(app);
    expect(email!.subject).toBe("You're invited to join Grace Fellowship on Prayer Team as a Church Admin");
    expect((await viewInvite(app, token)).json()).toMatchObject({
      inviterName: "Prayer Team",
      carriesChurchAdmin: true,
    });
  });

  test("a new person becomes a Church Admin", async () => {
    const { app, appoint } = await setUp();
    const token = await appoint(`new-${randomUUID()}@example.org`);

    const response = await app.inject({
      method: "POST",
      url: `/api/email-invites/by-token/${token}/accept-new`,
      headers: { origin },
      payload: { displayName: "Nia", password: "correct horse battery", agreeToTerms: true },
    });

    const { cookie } = sessionCookie(response);
    expect(((await me(app, cookie)).json() as MeResponse).member!.isChurchAdmin).toBe(true);
  });

  test("a Member of that Church is promoted and keeps their Teams", async () => {
    const { church, appoint } = await setUp();
    const token = await appoint(church.members.ann.email);

    await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`);

    const { member } = (await church.as.ann.get("/api/me")).json() as MeResponse;
    expect(member!.isChurchAdmin).toBe(true);
    expect(member!.teams.filter((team) => team.isMember).map((team) => team.name)).toEqual(["Youth"]);
  });

  test("a second role-carrying invite to a pending address is refused", async () => {
    const { app, church, appoint } = await setUp();
    await appoint("twice@example.org");

    await expect(app.inviteChurchAdmin(church.id, "TWICE@example.org")).rejects.toMatchObject({
      problem: { code: "invite_already_pending" },
    });
  });
});
