import { z } from "zod";

// An Account as the API shows it (GLOSSARY.md): never another Account's
// email, which only GET /api/me returns, for the signed-in one.
export const Account = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
});
export type Account = z.infer<typeof Account>;

// A Team the viewer can see: their own, or, for a Church Admin, every Team
// in the Church. `isMember` says whether they can post in it.
export const Team = z.object({
  id: z.uuid(),
  name: z.string(),
  isDefault: z.boolean(),
  isMember: z.boolean(),
});
export type Team = z.infer<typeof Team>;

// GET /api/teams: the default Team first, then by name.
export const TeamList = z.object({ items: z.array(Team) });
export type TeamList = z.infer<typeof TeamList>;

// The signed-in Account's Member: their Church and the Teams they can see.
export const Member = z.object({
  id: z.uuid(),
  church: z.object({ id: z.uuid(), name: z.string() }),
  isChurchAdmin: z.boolean(),
  teams: z.array(Team),
});
export type Member = z.infer<typeof Member>;

// GET /api/me: the signed-in Account, and its Member, or null for an
// Account with no Church yet, so the app can choose a screen.
export const MeResponse = Account.extend({ member: Member.nullable() });
export type MeResponse = z.infer<typeof MeResponse>;

// A Member the viewer has Blocked: GET /api/blocks, by display name.
export const BlockedMember = z.object({ id: z.uuid(), displayName: z.string() });
export type BlockedMember = z.infer<typeof BlockedMember>;
export const BlockList = z.object({ items: z.array(BlockedMember) });
export type BlockList = z.infer<typeof BlockList>;
