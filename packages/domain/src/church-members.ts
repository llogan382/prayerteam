import { z } from "zod";
import { PrayerRequestAuthor } from "./prayer-request.ts";

// A Church Admin's view of the Church's Members (#23): GET
// /api/church/members, by display name. No emails (#32): only the rejoin
// bar, which holds nothing else, shows one. `teams` are the Member's own,
// the default Team first, for Remove from Team.
export const ChurchMember = z.object({
  id: z.uuid(),
  displayName: z.string(),
  isChurchAdmin: z.boolean(),
  teams: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type ChurchMember = z.infer<typeof ChurchMember>;
export const ChurchMemberList = z.object({ items: z.array(ChurchMember) });
export type ChurchMemberList = z.infer<typeof ChurchMemberList>;

// A removed person's rejoin bar (#23): GET /api/church/rejoin-bars, newest
// first. `removedBy` is Former member once that Church Admin has left.
export const RejoinBar = z.object({
  id: z.uuid(),
  email: z.email(),
  removedBy: PrayerRequestAuthor,
  removedAt: z.iso.datetime({ offset: true }),
});
export type RejoinBar = z.infer<typeof RejoinBar>;
export const RejoinBarList = z.object({ items: z.array(RejoinBar) });
export type RejoinBarList = z.infer<typeof RejoinBarList>;
