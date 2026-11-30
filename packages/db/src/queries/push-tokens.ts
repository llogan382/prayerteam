// Push tokens through the viewer (#22): a device's Expo token, held for the
// session that registered it. Signing out there, or revoking the Account's
// sessions, deletes it with the session. Any signed-in Account may hold
// one; an Account with no Church gets no pushes.
import { and, eq } from "drizzle-orm";
import type { Database } from "../database.ts";
import { pushToken } from "../schema/notification.ts";
import type { Viewer } from "../viewer.ts";

// Idempotent, and marks the token seen. A token another Account registered
// on this device moves to this one, so the last person signed in there is
// the only one it notifies.
export async function registerPushToken(
  db: Database,
  viewer: Viewer,
  input: { sessionId: string; token: string; now: Date },
): Promise<void> {
  const owner = { accountId: viewer.account.id, sessionId: input.sessionId, lastSeenAt: input.now };
  await db
    .insert(pushToken)
    .values({ token: input.token, ...owner })
    .onConflictDoUpdate({ target: pushToken.token, set: owner });
}

// Only the viewer's own token; anyone else's is left alone.
export async function removePushToken(db: Database, viewer: Viewer, token: string): Promise<void> {
  await db.delete(pushToken).where(and(eq(pushToken.token, token), eq(pushToken.accountId, viewer.account.id)));
}
