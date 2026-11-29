import type { PrayerRequest } from "@prayerteam/domain";
import { api } from "../api";

// Whether the viewer may write on the request: Prayed Marks and Comments
// are for Members of its Team, not a Church Admin looking in, and never on
// an Archived request (#57).
export function useCanWrite(request: PrayerRequest): boolean {
  const me = api.query.useQuery("get", "/api/me");
  const inTeam = me.data?.member?.teams.some((team) => team.id === request.teamId && team.isMember) === true;
  return inTeam && request.state !== "archived";
}
