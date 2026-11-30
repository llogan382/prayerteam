// Background upkeep for notifications (#22), for jobs only: the push tokens
// a send goes to, dead tokens, and the daily cleanup.
import { inArray, lt } from "drizzle-orm";
import type { Database } from "../database.ts";
import { notification, pushToken } from "../schema/notification.ts";

const retentionMs = 30 * 24 * 60 * 60 * 1000;

export async function pushTokensOf(db: Database, accountIds: readonly string[]) {
  if (accountIds.length === 0) return [];
  return db
    .select({ accountId: pushToken.accountId, token: pushToken.token })
    .from(pushToken)
    .where(inArray(pushToken.accountId, [...accountIds]));
}

// Expo said the device is gone (DeviceNotRegistered).
export async function deletePushTokens(db: Database, tokens: readonly string[]): Promise<void> {
  if (tokens.length > 0) await db.delete(pushToken).where(inArray(pushToken.token, [...tokens]));
}

// Entries older than 30 days, and tokens unseen for as long: the app
// registers its token each time it starts signed in.
export async function cleanUpNotifications(db: Database, now: Date) {
  const cutoff = new Date(now.getTime() - retentionMs);
  const entries = await db
    .delete(notification)
    .where(lt(notification.createdAt, cutoff))
    .returning({ id: notification.id });
  const tokens = await db
    .delete(pushToken)
    .where(lt(pushToken.lastSeenAt, cutoff))
    .returning({ token: pushToken.token });
  return { entries: entries.length, tokens: tokens.length };
}
