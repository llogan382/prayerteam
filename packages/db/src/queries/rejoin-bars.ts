// The rejoin bar (#23): recorded by removal (church-members.ts), checked
// by joining (join.ts) and by Send Email Invite, listed and lifted by
// Church Admins. Lifting restores nothing: the person rejoins as a new
// Member (ADR 0010).
import type { RejoinBar } from "@prayerteam/domain";
import { and, desc, eq } from "drizzle-orm";
import type { Database, Transaction } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member } from "../schema/church.ts";
import { rejoinBar } from "../schema/rejoin-bar.ts";
import type { MemberViewer } from "../viewer.ts";
import { refused, type Written } from "./outcome.ts";

// Whether a normalised email is barred from the Church.
export async function isBarred(tx: Transaction, churchId: string, email: string): Promise<boolean> {
  const rows = await tx
    .select({ id: rejoinBar.id })
    .from(rejoinBar)
    .where(and(eq(rejoinBar.churchId, churchId), eq(rejoinBar.email, email)));
  return rows.length > 0;
}

// The removed Members list: newest removal first, for Church Admins.
export async function listRejoinBars(
  db: Database,
  viewer: MemberViewer,
): Promise<Written<RejoinBar[], "not_church_admin">> {
  if (!viewer.member.isChurchAdmin) return refused("not_church_admin");
  const rows = await db
    .select({
      id: rejoinBar.id,
      email: rejoinBar.email,
      removedAt: rejoinBar.removedAt,
      removerId: member.id,
      removerName: account.name,
    })
    .from(rejoinBar)
    .leftJoin(member, eq(member.id, rejoinBar.removedByMemberId))
    .leftJoin(account, eq(account.id, member.accountId))
    .where(eq(rejoinBar.churchId, viewer.member.churchId))
    .orderBy(desc(rejoinBar.removedAt), desc(rejoinBar.id));
  const value = rows.map((row) => ({
    id: row.id,
    email: row.email,
    removedBy:
      row.removerId && row.removerName !== null
        ? { kind: "member" as const, id: row.removerId, displayName: row.removerName }
        : { kind: "former_member" as const },
    removedAt: row.removedAt.toISOString(),
  }));
  return { ok: true, value };
}

// Lift a bar: the address can be invited and join again. One from another
// Church, or a missing one, is not_found.
export async function liftRejoinBar(
  db: Database,
  viewer: MemberViewer,
  barId: string,
): Promise<Written<null, "not_church_admin">> {
  if (!viewer.member.isChurchAdmin) return refused("not_church_admin");
  const deleted = await db
    .delete(rejoinBar)
    .where(and(eq(rejoinBar.id, barId), eq(rejoinBar.churchId, viewer.member.churchId)))
    .returning({ id: rejoinBar.id });
  return deleted.length > 0 ? { ok: true, value: null } : refused("not_found");
}
