import { z } from "zod";
import { Page } from "./pagination.ts";
import { PrayerRequestAuthor } from "./prayer-request.ts";

// A Prayer Request's thread (#57): its Comments, and from slice 3 its
// Updates, oldest first. A Former member's entries keep their place, with
// no name (ADR 0006).
export const ThreadEntry = z.object({
  kind: z.enum(["comment"]),
  id: z.uuid(),
  author: PrayerRequestAuthor,
  body: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  // Whether the viewer wrote it, so the app knows to offer Delete.
  isAuthor: z.boolean(),
});
export type ThreadEntry = z.infer<typeof ThreadEntry>;

// GET /api/prayer-requests/{id}/thread
export const ThreadPage = Page(ThreadEntry);
export type ThreadPage = z.infer<typeof ThreadPage>;

export const commentLimits = { body: 2000 } as const;

// POST /api/prayer-requests/{id}/comments. Surrounding spaces are trimmed.
export const NewComment = z.object({
  body: z.string().trim().min(1, "Write your Comment.").max(commentLimits.body, `Keep your Comment to ${commentLimits.body} characters.`),
});
export type NewComment = z.infer<typeof NewComment>;
