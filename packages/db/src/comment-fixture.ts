// A Comment written directly, for the fixtures (fixtures.ts).
import type { Database } from "./database.ts";
import { comment } from "./schema/comment.ts";
import { one } from "./queries/expect.ts";

export interface CommentFixture {
  prayerRequestId: string;
  // Null for a Former member's Comment (ADR 0006).
  authorMemberId: string | null;
  body: string;
  createdAt?: Date;
}

export async function addComment(db: Database, input: CommentFixture) {
  const created = one(
    await db
      .insert(comment)
      .values({
        prayerRequestId: input.prayerRequestId,
        authorMemberId: input.authorMemberId,
        body: input.body,
        ...(input.createdAt && { createdAt: input.createdAt }),
      })
      .returning({ id: comment.id }),
  );
  return { id: created.id };
}
