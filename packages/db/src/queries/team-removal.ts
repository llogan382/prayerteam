// A Church Admin removes a Member from one Team (#23): the Team-scope exit
// (departTeam in member-exit.ts). The Member stays in the Church and their
// other Teams, so removing them from their last Team is refused: a Member
// belongs to one or more Teams (GLOSSARY.md). Remove them from the Church
// instead.
import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../database.ts";
import { member, teamMembership } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";
import { asChurchAdmin } from "./email-invite-rows.ts";
import { departTeam } from "./member-exit.ts";
import { refused, type Written } from "./outcome.ts";
import type { RemoveRefusal } from "./church-members.ts";

export type TeamRemovalRefusal = RemoveRefusal | "cannot_remove_from_last_team";

// Like Remove from Church, only for Members who aren't Church Admins. A
// Member of another Church, a departed row, or a Team they aren't in is
// not_found.
export async function removeFromTeam(
  db: Database,
  viewer: MemberViewer,
  memberId: string,
  teamId: string,
): Promise<Written<null, TeamRemovalRefusal>> {
  return db.transaction(async (tx) => {
    const [admin] = await tx.select({ id: member.id }).from(member).where(asChurchAdmin(viewer));
    if (!admin) return refused("not_church_admin");
    // Locks the row, so a concurrent removal or leave waits.
    const [target] = await tx
      .select({ id: member.id, churchId: member.churchId, isChurchAdmin: member.isChurchAdmin })
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.churchId, viewer.member.churchId), isNotNull(member.accountId)))
      .for("update");
    if (!target) return refused("not_found");
    if (target.isChurchAdmin) return refused("cannot_remove_church_admin");
    const teams = await tx
      .select({ teamId: teamMembership.teamId })
      .from(teamMembership)
      .where(eq(teamMembership.memberId, target.id));
    if (!teams.some((row) => row.teamId === teamId)) return refused("not_found");
    if (teams.length === 1) return refused("cannot_remove_from_last_team");
    await departTeam(tx, target, teamId);
    return { ok: true as const, value: null };
  });
}
