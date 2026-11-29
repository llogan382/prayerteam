import type { PrayerRequest, PrayerRequestPage } from "@prayerteam/domain";
import { expect } from "vitest";
import type { Client } from "./members.ts";

// Shared by the Prayer Request tests.

export const feedUrl = (teamId: string, query = "") => `/api/teams/${teamId}/prayer-requests${query}`;
export const titles = (response: { json(): PrayerRequestPage }) => response.json().items.map((item) => item.title);

export async function post(client: Client, teamId: string, title: string, details?: string): Promise<PrayerRequest> {
  const response = await client.post(feedUrl(teamId), { title, ...(details !== undefined && { details }) });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

// Every requester write: (un-)mark Answered, (un-)archive.
export const requesterWrites = [
  ["PUT", "answered"],
  ["DELETE", "answered"],
  ["PUT", "archived"],
  ["DELETE", "archived"],
] as const;

export function send(client: Client, method: "PUT" | "DELETE", url: string) {
  return method === "PUT" ? client.put(url) : client.delete(url);
}
