import { describe, expect, test } from "vitest";
import { drainJobs, fixtures, sentEmails, testApp } from "./app.ts";
import { inviteLink, sendInvite } from "./invites.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

async function setUp() {
  const app = await testApp({ jobs: true });
  const church = await testChurch(app, {
    name: "Grace Fellowship",
    members: { pat: { churchAdmin: true, displayName: "Pat Admin" }, ann: {} },
  });
  return { app, church };
}

describe("sending an Email Invite", () => {
  test("a Church Admin's invite sends one email, to the normalised address, with one link", async () => {
    const { app, church } = await setUp();

    const response = await church.as.pat.post("/api/church/email-invites", { email: "New.Person@Example.org" });

    expect(response.statusCode).toBe(201);
    const drained = await drainJobs(app);
    expect(drained.failed).toEqual([]);
    const emails = sentEmails(app);
    expect(emails.map((email) => email.to)).toEqual(["new.person@example.org"]);
    const [email] = emails;
    expect(email!.subject).toBe("You're invited to join Grace Fellowship on Prayer Team");
    expect(email!.text).toContain("Pat Admin");
    expect(inviteLink(email!).link).toMatch(/^http:\/\/localhost:8081\/invite\/[\w-]{43}$/);
  });

  test("a Member who isn't a Church Admin can't send, and nothing is emailed", async () => {
    const { app, church } = await setUp();

    expectProblem(await church.as.ann.post("/api/church/email-invites", { email: "new@example.org" }), "not_found");

    await drainJobs(app);
    expect(sentEmails(app)).toEqual([]);
  });

  test("an address that isn't an email is refused", async () => {
    const { church } = await setUp();

    expectProblem(await church.as.pat.post("/api/church/email-invites", { email: "not an email" }), "validation_failed");
  });

  test("a Member of the same Church is already a member", async () => {
    const { church } = await setUp();

    const response = await church.as.pat.post("/api/church/email-invites", { email: church.members.ann.email.toUpperCase() });

    expectProblem(response, "already_a_member");
  });

  test("a second invite to a pending address is refused", async () => {
    const { app, church } = await setUp();
    await sendInvite(app, church.as.pat, "new@example.org");

    expectProblem(await church.as.pat.post("/api/church/email-invites", { email: "NEW@example.org" }), "invite_already_pending");
  });

  test("an address with an Account in another Church gets the same answer as a fresh one", async () => {
    const { app, church } = await setUp();
    const other = await fixtures(app).church({ name: "Elsewhere", members: { zed: {} } });

    const elsewhere = await church.as.pat.post("/api/church/email-invites", { email: other.members.zed!.email });
    const fresh = await church.as.pat.post("/api/church/email-invites", { email: "fresh@example.org" });

    expect(elsewhere.statusCode).toBe(201);
    expect(Object.keys(elsewhere.json())).toEqual(Object.keys(fresh.json()));
  });
});
