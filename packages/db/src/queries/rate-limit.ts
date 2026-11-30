// Rate-limit counters for the server's own routes (#43), in the table and
// storage Better Auth's limiter uses (#32), so limits hold across restarts
// and both servers of a deploy. Keys are prefixed so they never collide
// with Better Auth's.
import { sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { rateLimit } from "../schema/auth.ts";
import { one } from "./expect.ts";

// Counts one request for `key` and returns how many there have been in the
// current window, which starts at the first request after the last one
// ended. `last_request` holds the window's start, in epoch milliseconds.
export async function countRequest(db: Database, key: string, windowMs: number, now: Date): Promise<number> {
  const at = now.getTime();
  const expired = sql`${rateLimit.lastRequest} <= ${at - windowMs}`;
  const row = one(
    await db
      .insert(rateLimit)
      .values({ key: `server:${key}`, count: 1, lastRequest: at })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
          lastRequest: sql`case when ${expired} then ${at} else ${rateLimit.lastRequest} end`,
        },
      })
      .returning({ count: rateLimit.count }),
  );
  return row.count;
}
