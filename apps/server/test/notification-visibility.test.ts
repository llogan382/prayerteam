import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testDatabase } from "./app.ts";
import { comment } from "./comments.ts";
import { testChurch } from "./members.ts";
import { inbox, kinds, notificationsApp, registerToken, settle, unread } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

// Nobody hears about what they can't see, or what a Member they Blocked
// did (#22).
describe("notifications and visibility", () => {
  it("are never caused by a Member the recipient has Blocked, in the list or by push", async () => {
    const { app, push } = await notificationsApp();
    const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {} } });
    const bobsPhone = await registerToken(church.as.bob);
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    await post(church.as.ann, church.teams.Everyone!, "Blocked author's request");
    const cats = await post(church.as.cat, church.teams.Everyone!, "Cat's request");
    await church.as.bob.post(`/api/prayer-requests/${cats.id}/prayed-marks`);
    await comment(church.as.ann, cats.id, "A Comment from Ann");
    await church.as.ann.post(`/api/prayer-requests/${cats.id}/prayed-marks`);
    await settle(app);
    expect((await inbox(church.as.bob)).map((entry) => entry.prayerRequestId)).toEqual([cats.id]);
    expect(kinds(await inbox(church.as.cat)).sort()).toEqual(["comment", "new_prayer_request", "prayed"]);
    expect(push.sent.filter((m) => m.to === bobsPhone).map((m) => m.body)).toEqual([
      "Cat shared a prayer request with Everyone",
    ]);
  });

  it("keep a combined Prayed Mark entry when its latest person is Blocked afterwards, counting everyone", async () => {
    const { app } = await notificationsApp();
    const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {} } });
    const request = await post(church.as.ann, church.teams.Everyone!, "Exam");
    await church.as.bob.post(`/api/prayer-requests/${request.id}/prayed-marks`);
    await church.as.cat.post(`/api/prayer-requests/${request.id}/prayed-marks`);
    await settle(app);
    await church.as.ann.put(`/api/blocks/${church.members.cat.id}`);
    expect((await inbox(church.as.ann)).map((e) => [e.kind, e.people])).toEqual([["prayed", 2]]);
  });

  it("disappear once their request can't be seen, and when the target is deleted", async () => {
    const { app } = await notificationsApp();
    const church = await testChurch(app, {
      teams: ["Youth"],
      members: { ann: { teams: ["Everyone", "Youth"] }, bob: { teams: ["Everyone", "Youth"] } },
    });
    const youth = await post(church.as.ann, church.teams.Youth!, "In Youth");
    const everyone = await post(church.as.ann, church.teams.Everyone!, "In Everyone");
    await church.as.bob.post(`/api/prayer-requests/${everyone.id}/prayed-marks`);
    const doomed = await comment(church.as.ann, everyone.id, "Delete me");
    await settle(app);
    expect(kinds(await inbox(church.as.bob))).toEqual(["comment", "new_prayer_request", "new_prayer_request"]);

    await fixtures(app).setTeams(church, church.members.bob.id, ["Everyone"]);
    expect((await inbox(church.as.bob)).map((entry) => entry.snippet)).toEqual(["Delete me", "In Everyone"]);
    await church.as.ann.delete(`/api/comments/${doomed.id}`);
    expect(kinds(await inbox(church.as.bob))).toEqual(["new_prayer_request"]);
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    expect(await inbox(church.as.bob)).toEqual([]);
    expect(await unread(church.as.bob)).toBe(0);

    await testDatabase.db.execute(sql`delete from prayer_request where id = ${youth.id}`);
    const left = await testDatabase.db.execute<{ n: number }>(
      sql`select count(*)::int as n from notification where prayer_request_id = ${youth.id}`,
    );
    expect(left.rows).toEqual([{ n: 0 }]);
  });

  it("show the snippet as it is now, credited to Former member once the actor has left", async () => {
    const { app } = await notificationsApp();
    const church = await testChurch(app, { members: { ann: {}, bob: {} } });
    await post(church.as.ann, church.teams.Everyone!, `Pray for ${"a very long journey ".repeat(5)}`);
    await settle(app);
    await church.as.ann.delete("/api/church/membership");
    const [entry] = await inbox(church.as.bob);
    expect(entry!.actor).toEqual({ kind: "former_member" });
    expect(entry!.snippet).toHaveLength(80);
    expect(entry!.snippet!.endsWith("…")).toBe(true);
  });

  it("tell Church Admins, in the list only, when a Member joins", async () => {
    const { app, push } = await notificationsApp();
    const church = await testChurch(app, {
      members: { pat: { churchAdmin: true }, sam: { churchAdmin: true }, bob: {} },
    });
    const token = await fixtures(app).emailInvite(church, { email: "new@example.org" });
    const joined = await app.inject({
      method: "POST",
      url: `/api/email-invites/by-token/${token}/accept-new`,
      payload: { displayName: "Newcomer", password: "correct horse battery", agreeToTerms: true },
    });
    expect(joined.statusCode, joined.body).toBe(201);
    await settle(app);
    const [entry] = await inbox(church.as.pat);
    expect(entry).toMatchObject({
      kind: "member_joined",
      actor: { kind: "member", displayName: "Newcomer" },
      team: null,
      prayerRequestId: null,
    });
    expect(kinds(await inbox(church.as.sam))).toEqual(["member_joined"]);
    expect(await inbox(church.as.bob)).toEqual([]);
    expect(push.sent).toEqual([]);
  });
});
