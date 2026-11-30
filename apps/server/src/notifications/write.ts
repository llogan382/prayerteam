// A viewer-scoped write and the notification event it causes (#22), in one
// transaction: the fan-out is queued only if the write is, and a refused
// write queues nothing. `eventOf` returns null when the write needs no
// notice, such as a repeat of Answered.
import type { Database, Written } from "@prayerteam/db";
import type { NotificationEvent } from "@prayerteam/domain";
import type { Notify } from "./index.ts";

export function writeAndNotify<Value, Code extends string>(
  db: Database,
  notify: Notify,
  write: (tx: Database) => Promise<Written<Value, Code>>,
  eventOf: (value: Value) => NotificationEvent | null,
): Promise<Written<Value, Code>> {
  return db.transaction(async (tx) => {
    const outcome = await write(tx);
    const event = outcome.ok ? eventOf(outcome.value) : null;
    if (event) await notify(tx, event);
    return outcome;
  });
}
