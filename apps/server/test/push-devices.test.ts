import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { drainJobs, origin, signIn } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { notificationsApp, registerToken, settle } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

async function setUp() {
  const clock = new TestClock("2027-04-01T08:00:00Z");
  const { app, push } = await notificationsApp({ clock });
  const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {} } });
  const postAsAnn = async () => {
    await post(church.as.ann, church.teams.Everyone!, "Hello");
    await settle(app);
  };
  return { app, push, church, clock, postAsAnn };
}

const recipients = (push: { sent: { to: string }[] }) => push.sent.map((m) => m.to);

// Push tokens (#22): one per device, held for the session that registered it.
describe("push tokens", () => {
  it("push to every signed-in device until one is removed, and refuse anything that isn't a token", async () => {
    const { push, church, postAsAnn } = await setUp();
    const phone = await registerToken(church.as.bob);
    const tablet = await registerToken(church.as.bob);
    await registerToken(church.as.bob, phone);
    await postAsAnn();
    expect(recipients(push).sort()).toEqual([phone, tablet].sort());

    expect((await church.as.bob.delete(`/api/me/push-tokens/${encodeURIComponent(tablet)}`)).statusCode).toBe(204);
    // Someone else's token isn't theirs to remove.
    await church.as.ann.delete(`/api/me/push-tokens/${encodeURIComponent(phone)}`);
    push.sent.length = 0;
    await postAsAnn();
    expect(recipients(push)).toEqual([phone]);
    expectProblem(await church.as.bob.put("/api/me/push-tokens/not-a-token"), "validation_failed");
  });

  it("stop with sign-out on that device, and when the token moves to another Account", async () => {
    const { app, push, church, postAsAnn } = await setUp();
    const phone = await signIn(app, church.members.bob.email, church.members.bob.password);
    const token = "ExponentPushToken[shared-device]";
    const register = (cookie: string) =>
      app.inject({ method: "PUT", url: `/api/me/push-tokens/${encodeURIComponent(token)}`, headers: { cookie } });
    expect((await register(phone.cookie!)).statusCode).toBe(204);
    await app.inject({ method: "POST", url: "/api/auth/sign-out", headers: { origin, cookie: phone.cookie! } });
    await postAsAnn();
    expect(push.sent).toEqual([]);

    const bobAgain = await signIn(app, church.members.bob.email, church.members.bob.password);
    await register(bobAgain.cookie!);
    await registerToken(church.as.ann, token);
    await post(church.as.bob, church.teams.Everyone!, "From Bob");
    await settle(app);
    expect(push.sent.map((m) => [m.to, m.body])).toEqual([[token, "Bob shared a prayer request with Everyone"]]);
  });

  it("stop when the Member leaves the Church or deletes their Account", async () => {
    const { push, church, postAsAnn } = await setUp();
    await registerToken(church.as.bob);
    await registerToken(church.as.cat);
    await church.as.bob.delete("/api/church/membership");
    const deleted = await church.as.cat.post("/api/me/deletion", { password: church.members.cat.password });
    expect(deleted.statusCode, deleted.body).toBe(204);
    await postAsAnn();
    expect(push.sent).toEqual([]);
  });

  it("are deleted when Expo says the device is gone, at once or in the receipt 15 minutes later", async () => {
    const { app, push, church, clock, postAsAnn } = await setUp();
    const gone = await registerToken(church.as.bob);
    const laterGone = await registerToken(church.as.bob);
    const fine = await registerToken(church.as.bob);
    push.unregistered.add(gone);
    push.unregisteredInReceipt.add(laterGone);
    await postAsAnn();
    expect(recipients(push).sort()).toEqual([gone, laterGone, fine].sort());

    await clock.setTime("2027-04-01T08:16:00Z");
    // Other tests' receipts in this file's queue come due too.
    const drained = await drainJobs(app);
    expect(drained.completed.map((run) => run.name)).toContain("check-push-receipts");
    expect(drained.failed).toEqual([]);
    push.sent.length = 0;
    await postAsAnn();
    expect(recipients(push)).toEqual([fine]);
  });
});
