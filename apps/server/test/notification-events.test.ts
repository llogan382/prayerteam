import { describe, expect, it } from "vitest";
import { testChurch } from "./members.ts";
import { inbox, kinds, notificationsApp, settle, unread } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

// The event table (#22): who each event notifies, through the list.
describe("a new Prayer Request", () => {
  it("notifies every other Member of its Team, not the requester or Church Admins looking in", async () => {
    const { app } = await notificationsApp();
    const church = await testChurch(app, {
      teams: ["Youth"],
      members: {
        ann: { teams: ["Everyone", "Youth"] },
        bob: { teams: ["Youth"] },
        cat: {},
        pat: { churchAdmin: true },
      },
    });
    const request = await post(church.as.ann, church.teams.Youth!, "Pray for camp");
    await settle(app);

    const [entry] = await inbox(church.as.bob);
    expect(entry).toEqual({
      id: expect.any(String),
      kind: "new_prayer_request",
      actor: { kind: "member", id: church.members.ann.id, displayName: "Ann" },
      team: { id: church.teams.Youth, name: "Youth" },
      prayerRequestId: request.id,
      snippet: "Pray for camp",
      people: null,
      createdAt: expect.any(String),
      readAt: null,
    });
    expect(await unread(church.as.bob)).toBe(1);
    expect(kinds(await inbox(church.as.ann))).toEqual([]);
    expect(kinds(await inbox(church.as.cat))).toEqual([]);
    expect(kinds(await inbox(church.as.pat))).toEqual([]);
  });
});

describe("the quiet events", () => {
  it("un-answering, archiving, un-archiving, leaving and removal from a Team notify no one", async () => {
    const { app, push } = await notificationsApp();
    const church = await testChurch(app, {
      teams: ["Youth"],
      members: {
        ann: { teams: ["Everyone", "Youth"] },
        bob: { teams: ["Everyone", "Youth"] },
        cat: {},
        pat: { churchAdmin: true },
      },
    });
    const request = await post(church.as.ann, church.teams.Everyone!, "Quiet");
    await church.as.bob.post(`/api/prayer-requests/${request.id}/prayed-marks`);
    await church.as.ann.put(`/api/prayer-requests/${request.id}/answered`);
    await settle(app);
    const before = {
      ann: await inbox(church.as.ann),
      bob: await inbox(church.as.bob),
      pat: await inbox(church.as.pat),
    };
    const sent = push.sent.length;

    for (const [method, action] of [
      ["delete", "answered"],
      ["put", "archived"],
      ["delete", "archived"],
    ] as const) {
      expect((await church.as.ann[method](`/api/prayer-requests/${request.id}/${action}`)).statusCode).toBe(200);
    }
    expect(
      (await church.as.pat.delete(`/api/church/members/${church.members.bob.id}/teams/${church.teams.Youth}`))
        .statusCode,
    ).toBe(204);
    expect((await church.as.cat.delete("/api/church/membership")).statusCode).toBe(204);
    await settle(app);
    expect(await inbox(church.as.ann)).toEqual(before.ann);
    expect(await inbox(church.as.bob)).toEqual(before.bob);
    expect(await inbox(church.as.pat)).toEqual(before.pat);
    expect(push.sent).toHaveLength(sent);
  });
});
