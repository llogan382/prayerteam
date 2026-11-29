import { router } from "expo-router";
import { createFlag } from "../flag";
import { queryClient } from "../query-client";

// Set after joining a Church on the web, so the feed shows the one-time
// note about the app (#43).
export const joinedNote = createFlag();

// After either accept: forget the Account's old view of itself and go to
// the default Team's feed.
export async function goToJoinedTeam(teamId: string): Promise<void> {
  joinedNote.set();
  await queryClient.invalidateQueries();
  router.replace({ pathname: "/", params: { team: teamId } });
}
