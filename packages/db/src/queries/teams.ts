import type { Team } from "@prayerteam/domain";
import { asc, desc } from "drizzle-orm";
import type { Database } from "../database.ts";
import { team } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";
import { teamVisibleTo } from "./visibility.ts";

// List Teams (#33): the viewer's own, or every Team in the Church for a
// Church Admin, the default Team first, then by name.
export async function listTeams(db: Database, viewer: MemberViewer): Promise<Team[]> {
  const rows = await db
    .select({ id: team.id, name: team.name, isDefault: team.isDefault })
    .from(team)
    .where(teamVisibleTo(viewer))
    .orderBy(desc(team.isDefault), asc(team.name), asc(team.id));
  return rows.map((row) => ({ ...row, isMember: viewer.member.teamIds.includes(row.id) }));
}
