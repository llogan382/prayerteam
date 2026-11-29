import type { MeResponse } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { fixtures, me, origin, sentEmails, sessionCookie, testApp } from "./app.ts";
import { viewInvite } from "./invites.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

const newPerson = { displayName: "Nia New", password: "correct horse battery", agreeToTerms: true };

async function setUp(invite: { carriesChurchAdmin?: boolean } = {}) {
  const app = await testApp();
  const church = await testChurch(app, { name: "Grace Fellowship", teams: ["Youth"], members: { pat: { churchAdmin: true, displayName: "Pat" } } });
  // Unique, because the file's tests share one database.
  const email = `nia-${randomUUID()}@example.org`;
  const token = await fixtures(app).emailInvite(church, { email: email.toUpperCase(), senderMemberId: church.members.pat.id, ...invite });
  const accept = (body: object = newPerson) =>
    app.inject({ method: "POST", url: `/api/email-invites/by-token/${token}/accept-new`, headers: { origin }, payload: body });
  return { app, church, token, email, accept };
}

describe("the invite page's view", () => {
  test("names the Church, the inviter and the fixed address, and that no Account exists", async () => {
    const { app, token, email } = await setUp();

    const response = await viewInvite(app, token);

    expect(response.json()).toEqual({
      church: { name: "Grace Fellowship" },
      inviterName: "Pat",
      email,
      carriesChurchAdmin: false,
      accountExists: false,
    });
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
  });

  test("a made-up token isn't found", async () => {
    const { app } = await setUp();

    expectProblem(await viewInvite(app, "made-up-token"), "invite_not_found");
  });
});

describe("accepting as someone new", () => {
  test("creates the Account and Member in the default Team, signed in", async () => {
    const { app, church, token, email, accept } = await setUp();

    const response = await accept();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ church: { id: church.id, name: "Grace Fellowship" }, defaultTeamId: church.teams.Everyone });
    const { cookie } = sessionCookie(response);
    const signedIn = (await me(app, cookie)).json() as MeResponse;
    expect(signedIn).toMatchObject({ email, displayName: "Nia New", member: { isChurchAdmin: false } });
    expect(signedIn.member!.teams.filter((team) => team.isMember).map((team) => team.name)).toEqual(["Everyone"]);
    expectProblem(await viewInvite(app, token), "invite_used");
  });

  test("the new Account can reset its password", async () => {
    const { app, email, accept } = await setUp();
    await accept();

    await app.inject({ method: "POST", url: "/api/auth/request-password-reset", headers: { origin }, payload: { email } });
    await app.close();

    expect(sentEmails(app).map((sent) => sent.to)).toEqual([email]);
  });

  test("a role-carrying invite makes the new Member a Church Admin", async () => {
    const { app, accept } = await setUp({ carriesChurchAdmin: true });

    const { cookie } = sessionCookie(await accept());

    expect(((await me(app, cookie)).json() as MeResponse).member!.isChurchAdmin).toBe(true);
  });

  test("is refused without agreeing to the terms, with a short password, or for a taken address", async () => {
    const { app, token, email, accept } = await setUp();

    expectProblem(await accept({ ...newPerson, agreeToTerms: false }), "terms_not_accepted");
    expectProblem(await accept({ ...newPerson, password: "short" }), "validation_failed");
    expect((await viewInvite(app, token)).statusCode).toBe(200);

    await fixtures(app).account({ email });
    expectProblem(await accept(), "account_exists_sign_in");
    expect((await viewInvite(app, token)).json()).toMatchObject({ accountExists: true });
  });

  test("two accepts at once make one Member", async () => {
    const { accept } = await setUp();

    const responses = await Promise.all([accept(), accept()]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 410]);
  });
});
