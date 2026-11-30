// The notification fan-out (#22): one job per event, queued in the same
// transaction as the change. It writes every recipient's list entry and
// queues their pushes, in one transaction of its own, so a retry never
// leaves half an event behind.
import { pushTokensOf, recordNotifications } from "@prayerteam/db/system";
import { NotificationEvent, notificationText, productName } from "@prayerteam/domain";
import { defineJob, type Job } from "../jobs/define.ts";
import type { PushMessage } from "./push-sender.ts";

export function fanOutJob(sendPushes: Job<{ messages: PushMessage[] }>) {
  return defineJob({
    name: "notification-fan-out",
    payload: NotificationEvent,
    async run(event, { db, clock, enqueue }) {
      await db.transaction(async (tx) => {
        const pushes = await recordNotifications(tx, event, new Date(clock.now()));
        const tokens = await pushTokensOf(tx, [...new Set(pushes.map((p) => p.accountId))]);
        const messages = pushes.flatMap((p) =>
          tokens
            .filter((t) => t.accountId === p.accountId)
            .map((t) => ({
              to: t.token,
              title: productName,
              // Who did what, and where: never what anyone wrote.
              body: notificationText(p),
              badge: p.badge,
              data: { notificationId: p.notificationId, prayerRequestId: p.prayerRequestId },
            })),
        );
        if (messages.length > 0) await enqueue(sendPushes, { messages }, { tx });
      });
    },
  });
}
