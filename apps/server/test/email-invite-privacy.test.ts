import { Writable } from "node:stream";
import { describe, expect, test } from "vitest";
import { fixtures, origin, sentEmails, testApp, testAuthConfig } from "./app.ts";
import { sendInvite, viewInvite } from "./invites.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

// Every log line at info and above, as text.
function infoLogs() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(String(chunk));
      done();
    },
  });
  return { lines, logger: { level: "info", stream } };
}

describe("Email Invite privacy", () => {
  test("the invite email carries no Prayer Request content", async () => {
    const app = await testApp({ jobs: true });
    const church = await testChurch(app, { members: { pat: { churchAdmin: true }, ann: {} } });
    await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann.id,
      title: "A private placeholder title",
    });

    await sendInvite(app, church.as.pat, "new@example.org");

    const [email] = sentEmails(app);
    expect(email!.text + email!.html).not.toContain("A private placeholder title");
    expect(email!.text + email!.html).not.toContain("Ann");
  });

  test("the server log never contains the raw token", async () => {
    const { lines, logger } = infoLogs();
    const app = await testApp({ jobs: true, logger });
    const church = await testChurch(app, { members: { pat: { churchAdmin: true } } });
    const token = await sendInvite(app, church.as.pat, "new@example.org");

    await viewInvite(app, token);
    await app.inject({
      method: "POST",
      url: `/api/email-invites/by-token/${token}/accept-new`,
      headers: { origin },
      payload: { displayName: "Nia", password: "correct horse battery", agreeToTerms: true },
    });

    expect(lines.join("")).toContain("by-token/[redacted]");
    expect(lines.join("")).not.toContain(token);
  });

  test("repeated lookups from one address are rate-limited", async () => {
    const app = await testApp({ auth: { ...testAuthConfig(origin), rateLimit: true } });
    const look = () =>
      app.inject({ method: "GET", url: "/api/email-invites/by-token/made-up-token", remoteAddress: "203.0.113.9" });

    for (let n = 0; n < 30; n++) expectProblem(await look(), "invite_not_found");

    expectProblem(await look(), "rate_limited");
    expectProblem(await viewInvite(app, "made-up-token"), "invite_not_found");
  });
});
