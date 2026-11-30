import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testApp, testDatabase } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";

// Prayed Marks (#57): many per Member, never taken back, counted by person.
const markUrl = (id: string) => `/api/prayer-requests/${id}/prayed-marks`;

async function churchWithRequest() {
  const app = await testApp();
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: {}, bob: {}, cat: {}, dan: {}, pat: { churchAdmin: true, teams: ["Youth"] } },
  });
  const request = await post(church.as.ann, church.teams.Everyone!, "Pray for my exam");
  return { app, church, request };
}

describe("Prayed Marks", () => {
  it("counts people, not marks, and names up to two others, most recent first", async () => {
    const { church, request } = await churchWithRequest();
    const first = await church.as.bob.post(markUrl(request.id));
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json()).toEqual({ people: 1, prayedBy: [], viewerHasPrayed: true });
    expect((await church.as.bob.post(markUrl(request.id))).json().people).toBe(1);
    await church.as.cat.post(markUrl(request.id));
    await church.as.dan.post(markUrl(request.id));

    const asAnn = (await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json();
    expect(asAnn.prayers).toEqual({ people: 3, prayedBy: ["Dan", "Cat"], viewerHasPrayed: false });
    // Praying again moves Bob to the front.
    await church.as.bob.post(markUrl(request.id));
    expect((await church.as.ann.get(feedUrl(church.teams.Everyone!))).json().items[0].prayers.prayedBy).toEqual([
      "Bob",
      "Dan",
    ]);
    expect((await church.as.cat.get(`/api/prayer-requests/${request.id}`)).json().prayers).toEqual({
      people: 3,
      prayedBy: ["Bob", "Dan"],
      viewerHasPrayed: true,
    });
  });

  it("starts at nobody", async () => {
    const { request } = await churchWithRequest();
    expect(request.prayers).toEqual({ people: 0, prayedBy: [], viewerHasPrayed: false });
  });

  it("counts a Blocked Member's prayers without naming them", async () => {
    const { church, request } = await churchWithRequest();
    await church.as.bob.post(markUrl(request.id));
    expect((await church.as.ann.put(`/api/blocks/${church.members.bob.id}`)).statusCode).toBe(204);
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().prayers).toEqual({
      people: 1,
      prayedBy: [],
      viewerHasPrayed: false,
    });
  });

  it("keeps a Former member's prayers in the count, unnamed", async () => {
    const { app, church, request } = await churchWithRequest();
    await church.as.bob.post(markUrl(request.id));
    await church.as.bob.post(markUrl(request.id));
    await church.as.cat.post(markUrl(request.id));
    await fixtures(app).removeMember(church.members.bob.id);
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().prayers).toEqual({
      people: 2,
      prayedBy: ["Cat"],
      viewerHasPrayed: false,
    });
  });

  it("refuses the requester's own request, an Archived one, and a Team the viewer isn't in", async () => {
    const { app, church, request } = await churchWithRequest();
    expectProblem(await church.as.ann.post(markUrl(request.id)), "cannot_pray_own_request");
    expectProblem(await church.as.pat.post(markUrl(request.id)), "not_team_member");
    const archived = await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann.id,
      title: "Archived",
      archivedAt: new Date(),
    });
    expectProblem(await church.as.bob.post(markUrl(archived.id)), "prayer_request_archived");
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().prayers.people).toBe(0);
  });

  it("hides a request the viewer can't see, or that doesn't exist", async () => {
    const { church } = await churchWithRequest();
    const youth = await post(church.as.pat, church.teams.Youth!, "Youth retreat");
    expectProblem(await church.as.bob.post(markUrl(youth.id)), "not_found");
    expectProblem(await church.as.bob.post(markUrl(crypto.randomUUID())), "not_found");
    // A Block hides the requester's requests, so it can't be prayed for either.
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    const annsRequest = (await church.as.cat.get(feedUrl(church.teams.Everyone!))).json().items[0].id;
    expectProblem(await church.as.bob.post(markUrl(annsRequest)), "not_found");
  });

  it("is deleted with its Prayer Request", async () => {
    const { church, request } = await churchWithRequest();
    await church.as.bob.post(markUrl(request.id));
    // No delete route yet (#57 leaves it out): the cascade, directly.
    await testDatabase.db.execute(sql`delete from prayer_request where id = ${request.id}`);
    const left = await testDatabase.db.execute<{ n: number }>(
      sql`select count(*)::int as n from prayed_mark where prayer_request_id = ${request.id}`,
    );
    expect(left.rows).toEqual([{ n: 0 }]);
  });
});
