// An Update written directly, for the fixtures (fixtures.ts).
import type { Database } from "./database.ts";
import { prayerRequestUpdate } from "./schema/prayer-request-update.ts";
import { one } from "./queries/expect.ts";

export interface UpdateFixture {
  prayerRequestId: string;
  // Null for a Former member's Update (ADR 0006).
  authorMemberId: string | null;
  body: string;
  createdAt?: Date;
}

export async function addUpdate(db: Database, input: UpdateFixture) {
  const created = one(
    await db
      .insert(prayerRequestUpdate)
      .values({
        prayerRequestId: input.prayerRequestId,
        authorMemberId: input.authorMemberId,
        body: input.body,
        ...(input.createdAt && { createdAt: input.createdAt }),
      })
      .returning({ id: prayerRequestUpdate.id }),
  );
  return { id: created.id };
}
