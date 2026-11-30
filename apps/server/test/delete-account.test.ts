import type { ChurchMemberList, MeResponse, PrayerRequest } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { fixtures, me, signIn, testAccount, testApp } from "./app.ts";
import { comment, threadUrl, update } from "./comments.ts";
import { type Client, signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";
import { rateLimitedApp, untilRefused } from "./rate-limits.ts";

// Delete my Account (#23, slice 5): immediate, password first, every
// session revoked, the email erased; content kept as Former member unless
// they opt in to delete it all.
const deleteAccount = (client: Client, password: string, deleteContent?: boolean) =>
  client.post("/api/me/deletion", { password, ...(deleteContent !== undefined && { deleteContent }) });
const detail = async (client: Client, id: string): Promise<PrayerRequest> =>
  (await client.get(`/api/prayer-requests/${id}`)).json();

async function setUp() {
  const app = await testApp();
  const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {}, pat: { churchAdmin: true } } });
  const everyone = church.teams.Everyone!;
  const anns = await post(church.as.ann, everyone, "My exam");
  await update(church.as.ann, anns.id, "It's Tuesday.");
  await comment(church.as.bob, anns.id, "Praying for you");
  const bobs = await post(church.as.bob, everyone, "Bob's job");
  await comment(church.as.ann, bobs.id, "Good luck, Bob");
  await comment(church.as.cat, bobs.id, "Me too");
  await church.as.ann.post(`/api/prayer-requests/${bobs.id}/prayed-marks`);
  return { app, church, everyone, anns, bobs };
}

describe("deleting my Account", () => {
  it("needs the right password, and a wrong one changes nothing", async () => {
    const { church, anns } = await setUp();
    expectProblem(await deleteAccount(church.as.ann, "not my password"), "incorrect_password");
    expectProblem(await church.as.ann.post("/api/me/deletion", {}), "validation_failed");
    expect(((await church.as.ann.get("/api/me")).json() as MeResponse).member).not.toBeNull();
    expect(await detail(church.as.bob, anns.id)).toMatchObject({ state: "active", requester: { displayName: "Ann" } });
  });

  it("signs out every device, and keeps their content as Former member, Archived", async () => {
    const { app, church, everyone, anns, bobs } = await setUp();
    const ann = church.members.ann;
    const laptop = await signIn(app, ann.email, ann.password);

    expect((await deleteAccount(church.as.ann, ann.password)).statusCode).toBe(204);

    expectProblem(await church.as.ann.get("/api/me"), "unauthenticated");
    expectProblem(await me(app, laptop.cookie), "unauthenticated");
    expect((await signIn(app, ann.email, ann.password)).cookie).toBeUndefined();
    expect(await detail(church.as.bob, anns.id)).toMatchObject({
      requester: { kind: "former_member" },
      state: "archived",
      commentCount: 1,
    });
    expect(await detail(church.as.bob, bobs.id)).toMatchObject({
      commentCount: 2,
      prayers: { people: 1, prayedBy: [] },
    });
    for (const url of [
      feedUrl(everyone, "?tab=archived"),
      `/api/prayer-requests/${anns.id}`,
      threadUrl(anns.id),
      threadUrl(bobs.id),
      "/api/church/members",
    ]) {
      const body = (await church.as.pat.get(url)).body;
      expect(body).not.toContain("Ann");
      expect(body).not.toContain(ann.id);
    }
  });

  it("with deleteContent, deletes their requests with everything on them, and their words elsewhere", async () => {
    const { church, everyone, anns, bobs } = await setUp();
    await deleteAccount(church.as.ann, church.members.ann.password, true);

    expectProblem(await church.as.bob.get(`/api/prayer-requests/${anns.id}`), "not_found");
    expect((await church.as.bob.get(feedUrl(everyone, "?tab=archived"))).json().items).toEqual([]);
    expect(await detail(church.as.bob, bobs.id)).toMatchObject({
      state: "active",
      commentCount: 1,
      prayers: { people: 1 },
    });
    expect(
      (await church.as.bob.get(threadUrl(bobs.id))).json().items.map((entry: { body: string }) => entry.body),
    ).toEqual(["Me too"]);
  });

  it("deletes their requests for a Submitter too, with deleteContent", async () => {
    const { church, everyone } = await setUp();
    const forRuth: PrayerRequest = (
      await church.as.ann.post(feedUrl(everyone), { title: "Ruth", submitter: { kind: "named", name: "Ruth" } })
    ).json();
    await deleteAccount(church.as.ann, church.members.ann.password, true);
    expectProblem(await church.as.pat.get(`/api/prayer-requests/${forRuth.id}`), "not_found");
  });

  it("frees the email: a pending invite still works, as a new Account and Member", async () => {
    const { app, church, anns } = await setUp();
    const ann = church.members.ann;
    const token = await fixtures(app).emailInvite(church, { email: ann.email });
    await deleteAccount(church.as.ann, ann.password);

    const members: ChurchMemberList = (await church.as.pat.get("/api/church/members")).json();
    expect(members.items.map((item) => item.displayName)).toEqual(["Bob", "Cat", "Pat"]);
    const again = await testAccount(app, { email: ann.email });
    const client = await signedIn(app, again);
    expect((await client.post(`/api/email-invites/by-token/${token}/accept`)).statusCode).toBe(200);
    const rejoined: MeResponse = (await client.get("/api/me")).json();
    expect(rejoined.member!.id).not.toBe(ann.id);
    expect(await detail(client, anns.id)).toMatchObject({ isRequester: false, requester: { kind: "former_member" } });
  });

  it("works for an Account with no Church", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const client = await signedIn(app, account);
    expect((await deleteAccount(client, account.password)).statusCode).toBe(204);
    expectProblem(await client.get("/api/me"), "unauthenticated");
  });

  it("limits password tries per Account", async () => {
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const client = await signedIn(app, account);
    expect(await untilRefused(() => deleteAccount(client, "not my password"), 403)).toBe(11);
    expectProblem(await deleteAccount(client, account.password), "rate_limited");
  });
});
