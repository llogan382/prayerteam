import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { comment, update } from "./comments.ts";
import { testChurch } from "./members.ts";
import { inbox, notificationsApp, registerToken, settle } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

const pray = (id: string) => `/api/prayer-requests/${id}/prayed-marks`;
const settingsUrl = "/api/me/notification-settings";
const allOn = {
  push: { newPrayerRequests: true, followedActivity: true, prayersForMyRequests: true },
  mutedTeamIds: [] as string[],
};

async function churchWithDevices(clock = new TestClock()) {
  const { app, push } = await notificationsApp({ clock });
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: { teams: ["Everyone", "Youth"] }, bob: { teams: ["Everyone", "Youth"] }, cat: {} },
  });
  const tokens = {
    ann: await registerToken(church.as.ann),
    bob: await registerToken(church.as.bob),
    cat: await registerToken(church.as.cat),
  };
  return { app, push, church, tokens, clock };
}

// Push (#22): what Expo is asked to send.
describe("pushes", () => {
  it("say who did what and where, never what anyone wrote, with the unread count as the badge", async () => {
    const { app, push, church, tokens } = await churchWithDevices();
    const request = await post(church.as.ann, church.teams.Everyone!, "Secret title", "Secret details");
    await church.as.bob.post(pray(request.id));
    await comment(church.as.bob, request.id, "Secret comment");
    await update(church.as.ann, request.id, "Secret update");
    await church.as.ann.put(`/api/prayer-requests/${request.id}/answered`);
    await settle(app);

    expect(push.sent.map((m) => [m.to, m.body, m.badge])).toEqual([
      [tokens.bob, "Ann shared a prayer request with Everyone", 1],
      [tokens.cat, "Ann shared a prayer request with Everyone", 1],
      [tokens.ann, "1 person prayed for your request", 1],
      [tokens.ann, "Bob commented on a prayer request in Everyone", 2],
      [tokens.bob, "Ann posted an update on a prayer request in Everyone", 2],
      [tokens.bob, "Ann marked a prayer request answered in Everyone", 3],
    ]);
    expect(JSON.stringify(push.sent)).not.toMatch(/Secret/);
    const [first] = push.sent;
    expect(first!.data).toEqual({
      notificationId: (await inbox(church.as.bob)).at(-1)!.id,
      prayerRequestId: request.id,
    });
  });

  it("combine Prayed Marks, at most one push per request every 6 hours", async () => {
    const { app, push, church, tokens, clock } = await churchWithDevices(new TestClock("2027-03-01T08:00:00Z"));
    const request = await post(church.as.ann, church.teams.Everyone!, "Exam");
    await settle(app);
    push.sent.length = 0;
    for (const who of ["bob", "cat", "bob"] as const) await church.as[who].post(pray(request.id));
    await settle(app);
    const prayed = await inbox(church.as.ann);
    expect(prayed.map((e) => [e.kind, e.people, e.actor])).toEqual([["prayed", 2, null]]);
    expect(push.sent.map((m) => [m.to, m.body])).toEqual([[tokens.ann, "1 person prayed for your request"]]);

    // Read: the next prayer starts a new entry, still within the 6 hours.
    await church.as.ann.put(`/api/notifications/${prayed[0]!.id}/read`);
    await clock.setTime("2027-03-01T13:59:00Z");
    await church.as.cat.post(pray(request.id));
    await settle(app);
    expect((await inbox(church.as.ann)).map((e) => e.people)).toEqual([1, 2]);
    expect(push.sent).toHaveLength(1);

    await clock.setTime("2027-03-01T14:01:00Z");
    await church.as.bob.post(pray(request.id));
    await settle(app);
    expect((await inbox(church.as.ann)).map((e) => e.people)).toEqual([2, 2]);
    expect(push.sent.map((m) => m.body)).toEqual([
      "1 person prayed for your request",
      "2 people prayed for your request",
    ]);
  });

  it("follow each switch and Team mute, while the list still records everything", async () => {
    const { app, push, church, tokens } = await churchWithDevices();
    const set = async (who: "ann" | "bob", settings: typeof allOn) => {
      const response = await church.as[who].put(settingsUrl, settings);
      expect(response.statusCode, response.body).toBe(200);
      return response.json();
    };
    expect((await church.as.bob.get(settingsUrl)).json()).toEqual(allOn);
    // Cat's Team isn't Bob's to mute, so it's ignored.
    const bobs = await set("bob", { ...allOn, mutedTeamIds: [church.teams.Youth!, crypto.randomUUID()] });
    expect(bobs.mutedTeamIds).toEqual([church.teams.Youth]);
    await set("ann", { ...allOn, push: { ...allOn.push, prayersForMyRequests: false } });

    const youth = await post(church.as.ann, church.teams.Youth!, "Youth");
    const everyone = await post(church.as.ann, church.teams.Everyone!, "Everyone");
    await church.as.bob.post(pray(everyone.id));
    await settle(app);
    expect(push.sent.map((m) => [m.to, m.data.prayerRequestId])).toEqual([
      [tokens.bob, everyone.id],
      [tokens.cat, everyone.id],
    ]);
    expect((await inbox(church.as.bob)).map((e) => e.prayerRequestId)).toEqual([everyone.id, youth.id]);
    expect((await inbox(church.as.ann)).map((e) => e.kind)).toEqual(["prayed"]);

    push.sent.length = 0;
    await set("bob", {
      push: { newPrayerRequests: false, followedActivity: false, prayersForMyRequests: true },
      mutedTeamIds: [],
    });
    await post(church.as.ann, church.teams.Everyone!, "Another");
    await comment(church.as.ann, everyone.id, "Thanks");
    await settle(app);
    expect(push.sent.map((m) => m.to)).toEqual([tokens.cat]);
    expect((await inbox(church.as.bob)).map((e) => e.kind).slice(0, 2)).toEqual(["comment", "new_prayer_request"]);
  });
});
