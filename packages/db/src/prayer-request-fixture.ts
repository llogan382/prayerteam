// A Prayer Request written directly, for the fixtures (fixtures.ts).
import type { Database } from "./database.ts";
import { prayerRequest } from "./schema/prayer-request.ts";
import { one } from "./queries/expect.ts";

export interface PrayerRequestFixture {
  teamId: string;
  // Null for a Former member's request (ADR 0006).
  requesterMemberId: string | null;
  title: string;
  details?: string;
  // Posted for a Submitter (#51): no name means anonymous.
  submitter?: { name?: string; email?: string };
  answeredAt?: Date;
  archivedAt?: Date;
  createdAt?: Date;
}

export async function addPrayerRequest(db: Database, input: PrayerRequestFixture) {
  const created = one(
    await db
      .insert(prayerRequest)
      .values({
        teamId: input.teamId,
        requesterMemberId: input.requesterMemberId,
        forSubmitter: input.submitter !== undefined,
        submitterName: input.submitter?.name ?? null,
        submitterEmail: input.submitter?.email ?? null,
        title: input.title,
        details: input.details ?? null,
        answeredAt: input.answeredAt ?? null,
        archivedAt: input.archivedAt ?? null,
        ...(input.createdAt && { createdAt: input.createdAt }),
      })
      .returning({ id: prayerRequest.id }),
  );
  return { id: created.id };
}
