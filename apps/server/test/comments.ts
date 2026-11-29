import type { ThreadPage } from "@prayerteam/domain";
import { expect } from "vitest";
import { testApp } from "./app.ts";
import { type Client, testChurch } from "./members.ts";
import { post } from "./prayer-requests.ts";

// Shared by the thread, Comment and Update tests (#57).

export const threadUrl = (id: string, query = "") => `/api/prayer-requests/${id}/thread${query}`;
export const commentsUrl = (id: string) => `/api/prayer-requests/${id}/comments`;
export const bodies = (response: { json(): ThreadPage }) => response.json().items.map((entry) => entry.body);

export async function churchWithRequest() {
  const app = await testApp();
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: {}, bob: {}, cat: {}, pat: { churchAdmin: true, teams: ["Youth"] } },
  });
  const request = await post(church.as.ann, church.teams.Everyone!, "Pray for my exam");
  return { app, church, request };
}

export async function comment(client: Client, prayerRequestId: string, body: string) {
  const response = await client.post(commentsUrl(prayerRequestId), { body });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

export const updatesUrl = (id: string) => `/api/prayer-requests/${id}/updates`;

export async function update(client: Client, prayerRequestId: string, body: string) {
  const response = await client.post(updatesUrl(prayerRequestId), { body });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}
