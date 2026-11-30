// Sending pushes and checking their receipts (#22). Expo's tickets are
// checked about 15 minutes later; a device Expo no longer knows
// (DeviceNotRegistered), at once or in the receipt, loses its token.
import { deletePushTokens } from "@prayerteam/db/system";
import { z } from "zod";
import { defineJob } from "../jobs/define.ts";
import type { PushSender } from "./push-sender.ts";

const PushMessage = z.object({
  to: z.string(),
  title: z.string(),
  body: z.string(),
  badge: z.int(),
  data: z.object({ notificationId: z.uuid(), prayerRequestId: z.uuid().nullable() }),
});

const Ticket = z.object({ id: z.string(), token: z.string() });

// Expo takes 100 messages a request, and 1,000 receipt ids.
const sendChunk = 100;
const receiptChunk = 1000;
const receiptDelaySeconds = 15 * 60;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size) out.push(items.slice(start, start + size));
  return out;
}

export function pushJobs(push: PushSender) {
  const checkReceipts = defineJob({
    name: "check-push-receipts",
    payload: z.object({ tickets: z.array(Ticket) }),
    async run({ tickets }, { db }) {
      const tokenOf = new Map(tickets.map((ticket) => [ticket.id, ticket.token]));
      const gone: string[] = [];
      for (const ids of chunks([...tokenOf.keys()], receiptChunk)) {
        for (const [id, receipt] of Object.entries(await push.receipts(ids))) {
          const token = tokenOf.get(id);
          if (token && receipt.status === "error" && receipt.error === "DeviceNotRegistered") gone.push(token);
        }
      }
      await deletePushTokens(db, gone);
    },
  });

  const sendPushes = defineJob({
    name: "send-pushes",
    payload: z.object({ messages: z.array(PushMessage) }),
    async run({ messages }, { db, enqueue, log }) {
      const sent: z.infer<typeof Ticket>[] = [];
      const gone: string[] = [];
      const errors: Record<string, number> = {};
      for (const batch of chunks(messages, sendChunk)) {
        const tickets = await push.send(batch);
        tickets.forEach((ticket, index) => {
          // Expo answers with one ticket per message, in order.
          const token = batch[index]?.to;
          if (token === undefined) throw new Error("Expo returned more tickets than messages");
          if (ticket.status === "ok") sent.push({ id: ticket.id, token });
          else if (ticket.error === "DeviceNotRegistered") gone.push(token);
          else errors[ticket.error ?? "unknown"] = (errors[ticket.error ?? "unknown"] ?? 0) + 1;
        });
      }
      await deletePushTokens(db, gone);
      if (Object.keys(errors).length > 0) log.warn({ errors }, "some pushes were not sent");
      if (sent.length > 0) await enqueue(checkReceipts, { tickets: sent }, { delaySeconds: receiptDelaySeconds });
    },
  });

  return { sendPushes, checkReceipts };
}
