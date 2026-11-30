import type { PrayerRequest } from "@prayerteam/domain";
import { testApp } from "./app.ts";
import { type Client, testChurch } from "./members.ts";
import { post } from "./prayer-requests.ts";

// Leaving a Church (#23, slice 1; ADR 0006, ADR 0010).
export const leave = (client: Client) => client.delete("/api/church/membership");
export const detail = async (client: Client, id: string): Promise<PrayerRequest> =>
  (await client.get(`/api/prayer-requests/${id}`)).json();

export async function churchWithAnn() {
  const app = await testApp();
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: { teams: ["Everyone", "Youth"] }, bob: {}, cat: {}, pat: { churchAdmin: true } },
  });
  const everyone = church.teams.Everyone!;
  const request = await post(church.as.ann, everyone, "Pray for my exam");
  return { app, church, everyone, request };
}
