import type { PrayerRequest, PrayerRequestCounts } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { type Client, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

// A requester (ann), a teammate (bob) and a Church Admin of the Team (pat).
async function setUp() {
  const app = await testApp();
  const church = await testChurch(app, { members: { ann: {}, bob: {}, pat: { churchAdmin: true } } });
  const team = church.teams.Everyone!;
  const response = await church.as.ann.post(`/api/teams/${team}/prayer-requests`, { title: "Ann's request" });
  const request: PrayerRequest = response.json();
  const url = (action: "answered" | "archived") => `/api/prayer-requests/${request.id}/${action}`;
  const state = async (client: Client = church.as.bob) =>
    ((await client.get(`/api/prayer-requests/${request.id}`)).json() as PrayerRequest).state;
  const counts = async (): Promise<PrayerRequestCounts> =>
    (await church.as.bob.get(`/api/teams/${team}/prayer-request-counts`)).json();
  return { church, request, url, state, counts };
}

const writes = [
  ["PUT", "answered"],
  ["DELETE", "answered"],
  ["PUT", "archived"],
  ["DELETE", "archived"],
] as const;

function send(client: Client, method: "PUT" | "DELETE", url: string) {
  return method === "PUT" ? client.put(url) : client.delete(url);
}

describe("the requester's actions", () => {
  it("move the request between tabs: Answered, Archived, and back", async () => {
    const { church, url, state, counts } = await setUp();
    expect(await state()).toBe("active");

    const answered = await church.as.ann.put(url("answered"));
    expect(answered.statusCode).toBe(200);
    expect(answered.json()).toMatchObject({ state: "answered", isRequester: true });
    expect(await state()).toBe("answered");
    expect(await counts()).toEqual({ active: 0, answered: 1, archived: 0 });

    expect((await church.as.ann.put(url("archived"))).json()).toMatchObject({ state: "archived" });
    expect(await counts()).toEqual({ active: 0, answered: 0, archived: 1 });

    // Un-archiving restores the tab it was in.
    expect((await church.as.ann.delete(url("archived"))).json()).toMatchObject({ state: "answered" });

    expect((await church.as.ann.delete(url("answered"))).json()).toMatchObject({ state: "active" });
    await church.as.ann.put(url("archived"));
    expect((await church.as.ann.delete(url("archived"))).json()).toMatchObject({ state: "active" });
    expect(await counts()).toEqual({ active: 1, answered: 0, archived: 0 });
  });

  it("are idempotent", async () => {
    const { church, url, state } = await setUp();
    for (let i = 0; i < 2; i++) expect((await church.as.ann.put(url("answered"))).statusCode).toBe(200);
    expect(await state()).toBe("answered");
    for (let i = 0; i < 2; i++) expect((await church.as.ann.delete(url("answered"))).statusCode).toBe(200);
    expect((await church.as.ann.delete(url("archived"))).statusCode).toBe(200);
    expect(await state()).toBe("active");
  });

  it("are refused on an Archived request with prayer_request_archived, except un-archive", async () => {
    const { church, url, state } = await setUp();
    await church.as.ann.put(url("archived"));
    expectProblem(await church.as.ann.put(url("answered")), "prayer_request_archived");
    expectProblem(await church.as.ann.delete(url("answered")), "prayer_request_archived");
    expectProblem(await church.as.ann.put(url("archived")), "prayer_request_archived");
    expect(await state()).toBe("archived");
    expect((await church.as.ann.delete(url("archived"))).statusCode).toBe(200);
  });

  it.each(["bob", "pat"] as const)("are not_found for anyone but the requester (%s), Archived or not", async (who) => {
    const { church, request, url, state } = await setUp();
    for (const [method, action] of writes) {
      const response = await send(church.as[who], method, url(action));
      expectProblem(response, "not_found");
    }
    await church.as.ann.put(url("archived"));
    for (const [method, action] of writes) expectProblem(await send(church.as[who], method, url(action)), "not_found");
    expect(await state()).toBe("archived");
    const missing = await church.as.bob.put(`/api/prayer-requests/${randomUUID()}/answered`);
    expect((await church.as.bob.put(`/api/prayer-requests/${request.id}/answered`)).json()).toEqual(missing.json());
  });
});

describe("writes from outside the Team", () => {
  it("are not_found for a Member of another Team and a Church Admin not in it, as for a missing id", async () => {
    const app = await testApp();
    const church = await testChurch(app, {
      teams: ["A", "B"],
      members: { ben: { teams: ["B"] }, amy: { teams: ["A"] }, pat: { churchAdmin: true, teams: ["A"] } },
    });
    const request: PrayerRequest = (await church.as.ben.post(`/api/teams/${church.teams.B}/prayer-requests`, { title: "In B" })).json();
    const missing = (await church.as.amy.put(`/api/prayer-requests/${randomUUID()}/answered`)).json();
    for (const who of ["amy", "pat"] as const) {
      for (const [method, action] of writes) {
        const response = await send(church.as[who], method, `/api/prayer-requests/${request.id}/${action}`);
        expect(expectProblem(response, "not_found"), `${who} ${method} ${action}`).toEqual(missing);
      }
    }
    expect(((await church.as.ben.get(`/api/prayer-requests/${request.id}`)).json() as PrayerRequest).state).toBe("active");
  });
});
