import { z } from "zod";

// Delete my Account (#23): POST /api/me/deletion, from the app's settings
// and the public web page. The password guards an unlocked phone. With
// `deleteContent`, their Prayer Requests (with everything on them) and
// their Comments and Updates elsewhere are deleted outright; without it,
// they stay with their Teams as Former member.
export const AccountDeletion = z.object({
  password: z.string().min(1),
  deleteContent: z.boolean().default(false),
});
export type AccountDeletion = z.infer<typeof AccountDeletion>;
