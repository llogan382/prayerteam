// A Prayer Request written directly, for the fixtures (fixtures.ts).
import type { Database } from "./database.ts";
import { prayerRequest } from "./schema/prayer-request.ts";

export interface PrayerRequestFixture {
  teamId: string;
  // Null for a Former member's request (ADR 0006).
  requesterMemberId: string | null;
  title: string;
  details?: string;
  answeredAt?: Date;
  archivedAt?: Date;
  createdAt?: Date;
}

export async function addPrayerRequest(db: Database, input: PrayerRequestFixture) {
  const [created] = await db
    .insert(prayerRequest)
    .values({
      teamId: input.teamId,
      requesterMemberId: input.requesterMemberId,
      title: input.title,
      details: input.details ?? null,
      answeredAt: input.answeredAt ?? null,
      archivedAt: input.archivedAt ?? null,
      ...(input.createdAt && { createdAt: input.createdAt }),
    })
    .returning({ id: prayerRequest.id });
  return { id: created!.id };
}
