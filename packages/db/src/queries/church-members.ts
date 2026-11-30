// A Church Admin's Members (#23): the list, and Remove from Church. Removal
// is the Church-scope exit (member-exit.ts) plus what leaving doesn't do:
// every session is revoked, and the email is barred from rejoining, with
// any pending Email Invite to it cancelled: after a lift, a fresh one.
import type { ChurchMember } from "@prayerteam/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { account, session } from "../schema/auth.ts";
import { member, team, teamMembership } from "../schema/church.ts";
import { emailInvite } from "../schema/email-invite.ts";
import { rejoinBar } from "../schema/rejoin-bar.ts";
import type { MemberViewer } from "../viewer.ts";
import { asChurchAdmin } from "./email-invite-rows.ts";
import { departChurch } from "./member-exit.ts";
import { refused, type Written } from "./outcome.ts";

// Members with an Account, by name: a departed row has none (ADR 0010).
// Each with their Teams, the default Team first, then by name.
const memberTeams = sql<ChurchMember["teams"]>`coalesce((
  select json_agg(json_build_object('id', ${team.id}, 'name', ${team.name}) order by ${team.isDefault} desc, ${team.name}, ${team.id})
  from ${teamMembership} join ${team} on ${team.id} = ${teamMembership.teamId}
  where ${teamMembership.memberId} = ${member.id}
), '[]')`;

export async function listChurchMembers(
  db: Database,
  viewer: MemberViewer,
): Promise<Written<ChurchMember[], "not_church_admin">> {
  if (!viewer.member.isChurchAdmin) return refused("not_church_admin");
  const value = await db
    .select({ id: member.id, displayName: account.name, isChurchAdmin: member.isChurchAdmin, teams: memberTeams })
    .from(member)
    .innerJoin(account, eq(account.id, member.accountId))
    .where(eq(member.churchId, viewer.member.churchId))
    .orderBy(asc(account.name), asc(member.id));
  return { ok: true, value };
}

export type RemoveRefusal = "not_church_admin" | "cannot_remove_church_admin";

// Remove from Church, in one transaction. Only a Member who isn't a Church
// Admin, yourself included (#23's interim rule); anyone not in the Church
// is not_found. Sessions are deleted outright, so the next request from
// any of their devices gets 401 (ADR 0003).
export async function removeFromChurch(
  db: Database,
  viewer: MemberViewer,
  memberId: string,
): Promise<Written<null, RemoveRefusal>> {
  return db.transaction(async (tx) => {
    const [admin] = await tx.select({ id: member.id }).from(member).where(asChurchAdmin(viewer));
    if (!admin) return refused("not_church_admin");
    // Locks the row, so a concurrent leave or second removal waits.
    const [target] = await tx
      .select({ id: member.id, isChurchAdmin: member.isChurchAdmin, accountId: account.id, email: account.email })
      .from(member)
      .innerJoin(account, eq(account.id, member.accountId))
      .where(and(eq(member.id, memberId), eq(member.churchId, viewer.member.churchId)))
      .for("update", { of: member });
    if (!target) return refused("not_found");
    if (target.isChurchAdmin) return refused("cannot_remove_church_admin");
    await departChurch(tx, target.id);
    await tx.delete(session).where(eq(session.userId, target.accountId));
    await tx
      .update(emailInvite)
      .set({ status: "cancelled", cancelledAt: sql`now()` })
      .where(
        and(
          eq(emailInvite.churchId, viewer.member.churchId),
          eq(emailInvite.email, target.email),
          eq(emailInvite.status, "pending"),
        ),
      );
    await tx
      .insert(rejoinBar)
      .values({
        churchId: viewer.member.churchId,
        email: target.email,
        removedByMemberId: admin.id,
        removedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: [rejoinBar.churchId, rejoinBar.email],
        set: { removedByMemberId: admin.id, removedAt: sql`now()` },
      });
    return { ok: true as const, value: null };
  });
}
