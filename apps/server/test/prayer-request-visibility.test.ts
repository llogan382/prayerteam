import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixtures, testApp } from "./app.ts";
import { signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post, titles } from "./prayer-requests.ts";

describe("visibility", () => {
  async function twoTeams() {
    const app = await testApp();
    const church = await testChurch(app, {
      teams: ["A", "B"],
      members: { amy: { teams: ["A"] }, ben: { teams: ["B"] }, pat: { churchAdmin: true, teams: [] } },
    });
    const inB = await post(church.as.ben, church.teams.B!, "Team B's request");
    return { app, church, inB };
  }

  it("hides another Team's Prayer Request exactly as if it didn't exist", async () => {
    const { church, inB } = await twoTeams();
    const hidden = await church.as.amy.get(`/api/prayer-requests/${inB.id}`);
    const missing = await church.as.amy.get(`/api/prayer-requests/${randomUUID()}`);
    expectProblem(hidden, "not_found");
    expect(hidden.json()).toEqual(missing.json());
    expectProblem(await church.as.amy.get(feedUrl(church.teams.B!)), "not_found");
    expectProblem(await church.as.amy.get(`/api/teams/${church.teams.B}/prayer-request-counts`), "not_found");
  });

  it("lets a Church Admin read every Team in their Church", async () => {
    const { church, inB } = await twoTeams();
    expect(titles(await church.as.pat.get(feedUrl(church.teams.B!)))).toEqual(["Team B's request"]);
    expect((await church.as.pat.get(`/api/prayer-requests/${inB.id}`)).json()).toMatchObject({
      id: inB.id,
      isRequester: false,
    });
  });

  it("keeps Churches apart, for Members and Church Admins", async () => {
    const { app, church, inB } = await twoTeams();
    const other = await testChurch(app, { members: { zed: {}, ada: { churchAdmin: true } } });
    for (const client of [other.as.zed, other.as.ada]) {
      expectProblem(await client.get(`/api/prayer-requests/${inB.id}`), "not_found");
      expectProblem(await client.get(feedUrl(church.teams.B!)), "not_found");
      expectProblem(await client.get(`/api/teams/${church.teams.B}/prayer-request-counts`), "not_found");
    }
  });

  it("follows Team changes on the next request", async () => {
    const { app, church, inB } = await twoTeams();
    await fixtures(app).setTeams(church, church.members.amy.id, ["A", "B"]);
    expect((await church.as.amy.get(`/api/prayer-requests/${inB.id}`)).statusCode).toBe(200);
    await fixtures(app).setTeams(church, church.members.ben.id, ["A"]);
    expectProblem(await church.as.ben.get(`/api/prayer-requests/${inB.id}`), "not_found");
  });

  it("refuses every Team route to an Account with no Church with not_a_member", async () => {
    const { app, church, inB } = await twoTeams();
    const client = await signedIn(app, await fixtures(app).account());
    const team = church.teams.B!;
    const request = `/api/prayer-requests/${inB.id}`;
    const block = `/api/blocks/${church.members.ben.id}`;
    for (const response of [
      await client.get("/api/teams"),
      await client.get(feedUrl(team)),
      await client.get(`/api/teams/${team}/prayer-request-counts`),
      await client.post(feedUrl(team), { title: "Hi" }),
      await client.get(request),
      await client.put(`${request}/answered`),
      await client.delete(`${request}/answered`),
      await client.put(`${request}/archived`),
      await client.delete(`${request}/archived`),
      await client.get("/api/blocks"),
      await client.put(block),
      await client.delete(block),
    ]) {
      expectProblem(response, "not_a_member");
    }
  });
});
