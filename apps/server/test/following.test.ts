import { describe, expect, it } from "vitest";
import { comment, update } from "./comments.ts";
import { testChurch } from "./members.ts";
import { inbox, kinds, notificationsApp, settle } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

async function churchWithRequest() {
  const { app, push } = await notificationsApp();
  const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {}, dan: {} } });
  const request = await post(church.as.ann, church.teams.Everyone!, "Pray for my exam");
  await settle(app);
  return { app, push, church, request };
}

const following = (id: string) => `/api/prayer-requests/${id}/following`;
const pray = (id: string) => `/api/prayer-requests/${id}/prayed-marks`;

// Following (#22): who hears about Updates, Comments and Answered.
describe("Following", () => {
  it("starts when a Member posts, prays or Comments, and the request says so", async () => {
    const { church, request } = await churchWithRequest();
    expect(request.isFollowing).toBe(true);
    expect((await church.as.bob.get(`/api/prayer-requests/${request.id}`)).json().isFollowing).toBe(false);
    await church.as.bob.post(pray(request.id));
    await comment(church.as.cat, request.id, "Praying");
    expect((await church.as.bob.get(`/api/prayer-requests/${request.id}`)).json().isFollowing).toBe(true);
    expect((await church.as.cat.get(`/api/prayer-requests/${request.id}`)).json().isFollowing).toBe(true);
  });

  it("tells followers, not the actor or anyone else, of Comments, Updates and Answered", async () => {
    const { app, church, request } = await churchWithRequest();
    await church.as.bob.post(pray(request.id));
    await comment(church.as.cat, request.id, "Praying for you");
    await settle(app);

    expect(kinds(await inbox(church.as.ann))).toEqual(["comment", "prayed"]);
    expect(kinds(await inbox(church.as.bob))).toEqual(["comment", "new_prayer_request"]);
    expect(kinds(await inbox(church.as.cat))).toEqual(["new_prayer_request"]);

    await update(church.as.ann, request.id, "Passed!");
    await church.as.ann.put(`/api/prayer-requests/${request.id}/answered`);
    await settle(app);
    const [answered, updated] = await inbox(church.as.cat);
    expect(updated).toMatchObject({
      kind: "update",
      actor: { displayName: "Ann" },
      snippet: "Passed!",
      prayerRequestId: request.id,
    });
    expect(answered).toMatchObject({ kind: "answered", snippet: "Pray for my exam" });
    expect(kinds(await inbox(church.as.bob)).slice(0, 2)).toEqual(["answered", "update"]);
    expect(kinds(await inbox(church.as.ann))).toEqual(["comment", "prayed"]);
    expect(kinds(await inbox(church.as.dan))).toEqual(["new_prayer_request"]);
  });

  it("stops at an unfollow, which praying or Commenting again doesn't undo, until followed by hand", async () => {
    const { app, church, request } = await churchWithRequest();
    await comment(church.as.bob, request.id, "First");
    const unfollowed = await church.as.bob.delete(following(request.id));
    expect(unfollowed.statusCode, unfollowed.body).toBe(200);
    expect(unfollowed.json().isFollowing).toBe(false);
    await church.as.bob.post(pray(request.id));
    await comment(church.as.bob, request.id, "Again");
    await comment(church.as.cat, request.id, "Me too");
    await settle(app);
    expect(kinds(await inbox(church.as.bob))).toEqual(["new_prayer_request"]);

    expect((await church.as.bob.put(following(request.id))).json().isFollowing).toBe(true);
    await comment(church.as.cat, request.id, "And again");
    await settle(app);
    expect(kinds(await inbox(church.as.bob))).toEqual(["comment", "new_prayer_request"]);
  });

  it("can be started by hand by anyone who can see the request, and not otherwise", async () => {
    const { app, church, request } = await churchWithRequest();
    expect((await church.as.dan.put(following(request.id))).json().isFollowing).toBe(true);
    await church.as.ann.put(`/api/prayer-requests/${request.id}/answered`);
    // Marking it Answered again is a repeat, which tells nobody.
    await church.as.ann.put(`/api/prayer-requests/${request.id}/answered`);
    await settle(app);
    expect(kinds(await inbox(church.as.dan))).toEqual(["answered", "new_prayer_request"]);
    expect((await church.as.dan.put(following(crypto.randomUUID()))).statusCode).toBe(404);
  });
});
