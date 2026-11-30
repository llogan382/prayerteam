import type { EmailInvitePage } from "@prayerteam/domain";
import { TestClock } from "pg-boss";
import { describe, expect, test } from "vitest";
import { testApp } from "./app.ts";
import { newestToken, sendInvite, viewInvite } from "./invites.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

const [hour, day] = [60 * 60 * 1000, 24 * 60 * 60 * 1000];

async function setUp() {
  const clock = new TestClock("2027-01-10T12:00:00Z");
  const app = await testApp({ jobs: true, clock });
  const church = await testChurch(app, {
    members: { pat: { churchAdmin: true, displayName: "Pat" }, sam: { churchAdmin: true }, ann: {} },
  });
  const later = (ms: number) => clock.setTime(clock.now() + ms);
  const pending = async () => ((await church.as.sam.get("/api/church/email-invites")).json() as EmailInvitePage).items;
  return { app, church, later, pending };
}

describe("the pending list", () => {
  test("shows every Church Admin's pending invites, newest first, to Church Admins only", async () => {
    const { app, church, later, pending } = await setUp();
    await sendInvite(app, church.as.pat, "one@example.org");
    await later(hour);
    await sendInvite(app, church.as.pat, "two@example.org");

    expect(await pending()).toEqual([
      expect.objectContaining({
        email: "two@example.org",
        sentBy: { displayName: "Pat" },
        isExpired: false,
        expiresAt: "2027-01-24T13:00:00.000Z",
      }),
      expect.objectContaining({ email: "one@example.org", sentBy: { displayName: "Pat" } }),
    ]);
    expectProblem(await church.as.ann.get("/api/church/email-invites"), "not_found");
  });
});

describe("expiry, resend and cancel", () => {
  test("a link works until 14 days have passed, then is expired but resendable", async () => {
    const { app, church, later, pending } = await setUp();
    const token = await sendInvite(app, church.as.pat, "new@example.org");

    await later(14 * day - hour);
    expect((await viewInvite(app, token)).statusCode).toBe(200);
    await later(hour + 60 * 1000);
    expectProblem(await viewInvite(app, token), "invite_expired");

    const [invite] = await pending();
    expect(invite!.isExpired).toBe(true);
    expect((await church.as.pat.post(`/api/church/email-invites/${invite!.id}/resend`)).statusCode).toBe(202);
    const fresh = await newestToken(app, "new@example.org");
    expect((await viewInvite(app, fresh)).statusCode).toBe(200);
    expect((await pending())[0]!.isExpired).toBe(false);
  });

  test("a resend sends a new link and retires the old one", async () => {
    const { app, church, pending } = await setUp();
    const first = await sendInvite(app, church.as.pat, "new@example.org");
    const [invite] = await pending();

    await church.as.sam.post(`/api/church/email-invites/${invite!.id}/resend`);
    const second = await newestToken(app, "new@example.org");

    expect(second).not.toBe(first);
    expectProblem(await viewInvite(app, first), "invite_superseded");
    expect((await viewInvite(app, second)).statusCode).toBe(200);
  });

  test("a cancelled invite's link says so, and it leaves the list", async () => {
    const { app, church, pending } = await setUp();
    const token = await sendInvite(app, church.as.pat, "new@example.org");
    const [invite] = await pending();

    expectProblem(await church.as.ann.delete(`/api/church/email-invites/${invite!.id}`), "not_found");
    expect((await church.as.sam.delete(`/api/church/email-invites/${invite!.id}`)).statusCode).toBe(204);

    expectProblem(await viewInvite(app, token), "invite_cancelled");
    expect(await pending()).toEqual([]);
  });

  test("another Church's Church Admin can't resend or cancel it", async () => {
    const { app, church, pending } = await setUp();
    await sendInvite(app, church.as.pat, "new@example.org");
    const [invite] = await pending();
    const other = await testChurch(app, { name: "Elsewhere", members: { oz: { churchAdmin: true } } });

    expectProblem(await other.as.oz.post(`/api/church/email-invites/${invite!.id}/resend`), "not_found");
    expectProblem(await other.as.oz.delete(`/api/church/email-invites/${invite!.id}`), "not_found");
  });
});

describe("the daily limit", () => {
  test("the 51st send in a day is refused; the next day it's allowed", async () => {
    const { church, later } = await setUp();
    for (let n = 1; n <= 50; n++) {
      expect(
        (await church.as.pat.post("/api/church/email-invites", { email: `person${n}@example.org` })).statusCode,
      ).toBe(201);
    }

    expectProblem(
      await church.as.pat.post("/api/church/email-invites", { email: "person51@example.org" }),
      "invite_limit_reached",
    );
    await later(day);
    expect((await church.as.pat.post("/api/church/email-invites", { email: "person51@example.org" })).statusCode).toBe(
      201,
    );
  });
});
