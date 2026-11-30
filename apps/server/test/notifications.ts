import type { Notification } from "@prayerteam/domain";
import { expect } from "vitest";
import type { App } from "../src/app.ts";
import type { PushMessage, PushSender } from "../src/notifications/push-sender.ts";
import { drainJobs, testApp } from "./app.ts";
import type { Client } from "./members.ts";

// Shared by the notification tests (#22): an app whose jobs run when
// drained, with a push sender that records what it was asked to send.

export type RecordingPushSender = PushSender & {
  sent: PushMessage[];
  // Tokens the next send reports as DeviceNotRegistered, at once or in
  // the receipt.
  unregistered: Set<string>;
  unregisteredInReceipt: Set<string>;
};

function recordingPushSender(): RecordingPushSender {
  const sent: PushMessage[] = [];
  const unregistered = new Set<string>();
  const unregisteredInReceipt = new Set<string>();
  const tickets = new Map<string, string>();
  return {
    sent,
    unregistered,
    unregisteredInReceipt,
    send(messages) {
      sent.push(...messages);
      return Promise.resolve(
        messages.map((message) => {
          if (unregistered.has(message.to)) return { status: "error", error: "DeviceNotRegistered" };
          const id = crypto.randomUUID();
          tickets.set(id, message.to);
          return { status: "ok", id };
        }),
      );
    },
    receipts(ids) {
      return Promise.resolve(
        Object.fromEntries(
          ids.map((id) => [
            id,
            unregisteredInReceipt.has(tickets.get(id) ?? "")
              ? { status: "error", error: "DeviceNotRegistered" }
              : { status: "ok" },
          ]),
        ),
      );
    },
  };
}

export async function notificationsApp(config: Parameters<typeof testApp>[0] = {}) {
  const push = recordingPushSender();
  const app = await testApp({ jobs: true, push, ...config });
  return { app, push };
}

// Runs the fan-out and the sends it queued.
export async function settle(app: App) {
  const drained = await drainJobs(app);
  expect(drained.failed).toEqual([]);
}

export async function inbox(client: Client): Promise<Notification[]> {
  const response = await client.get("/api/notifications");
  expect(response.statusCode, response.body).toBe(200);
  return response.json().items;
}

export async function unread(client: Client): Promise<number> {
  const response = await client.get("/api/notifications/unread-count");
  expect(response.statusCode, response.body).toBe(200);
  return response.json().count;
}

export const kinds = (entries: Notification[]) => entries.map((entry) => entry.kind);

export async function registerToken(client: Client, token = `ExponentPushToken[${crypto.randomUUID()}]`) {
  const response = await client.put(`/api/me/push-tokens/${encodeURIComponent(token)}`);
  expect(response.statusCode, response.body).toBe(204);
  return token;
}
