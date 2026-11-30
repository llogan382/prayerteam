import type { PrayerRequest } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { testChurch } from "./members.ts";

describe("Members' emails", () => {
  it("appear in no response, apart from your own on GET /api/me", async () => {
    const app = await testApp();
    const church = await testChurch(app, { teams: ["Youth"], members: { ann: { churchAdmin: true }, bob: {} } });
    const team = church.teams.Everyone!;
    const posted: PrayerRequest = (
      await church.as.bob.post(`/api/teams/${team}/prayer-requests`, { title: "Hi" })
    ).json();
    const bobsRequest = `/api/prayer-requests/${posted.id}`;
    await church.as.ann.put(`/api/blocks/${church.members.bob.id}`);
    const bodies = [
      (await church.as.bob.put(`${bobsRequest}/answered`)).body,
      (await church.as.ann.get("/api/blocks")).body,
      (await church.as.ann.get("/api/teams")).body,
      (await church.as.ann.delete(`/api/blocks/${church.members.bob.id}`)).body,
      (await church.as.ann.get(`/api/teams/${team}/prayer-requests?tab=answered`)).body,
      (await church.as.ann.get(bobsRequest)).body,
      (await church.as.bob.get("/api/me")).body,
    ];
    expect(bodies.join("\n")).toContain("Bob");
    for (const body of bodies) expect(body).not.toContain(church.members.ann.email);
    for (const body of bodies.slice(0, -1)) expect(body).not.toContain(church.members.bob.email);
  });
});
