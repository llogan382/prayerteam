// A Church Admin's Church settings (#35): the retention period (ADR 0008).
// Always the viewer's own Church, with the Church Admin check in the WHERE
// clause (ADR 0004).
import {
  type ChurchSettings,
  type ChurchSettingsChange,
  type RetentionPeriod,
  shortensRetention,
} from "@prayerteam/domain";
import { eq } from "drizzle-orm";
import type { Database } from "../database.ts";
import { church, member } from "../schema/church.ts";
import type { MemberViewer } from "../viewer.ts";
import { asChurchAdmin } from "./email-invite-rows.ts";
import { refused, type Refused, type Written } from "./outcome.ts";
import { dueWithinADay } from "./retention-due.ts";

function adminChurch(db: Database, viewer: MemberViewer) {
  return db
    .select({ id: church.id, retentionPeriod: church.retentionPeriod })
    .from(church)
    .innerJoin(member, eq(member.churchId, church.id))
    .where(asChurchAdmin(viewer));
}

export async function getChurchSettings(
  db: Database,
  viewer: MemberViewer,
): Promise<Written<ChurchSettings, "not_church_admin">> {
  const [row] = await adminChurch(db, viewer);
  return row ? { ok: true, value: { retentionPeriod: row.retentionPeriod } } : refused("not_church_admin");
}

// How many Archived Prayer Requests `period` would delete within a day.
export async function retentionPreview(
  db: Database,
  viewer: MemberViewer,
  period: RetentionPeriod,
  now: Date,
): Promise<Written<number, "not_church_admin">> {
  const [row] = await adminChurch(db, viewer);
  if (!row) return refused("not_church_admin");
  return { ok: true, value: await dueWithinADay(db, row.id, period, now) };
}

export type NeedsConfirmation = Refused<"retention_change_needs_confirmation"> & { deletionCount: number };

// Saves the period. A shorter one that would delete anything within a day
// needs that count confirmed, and a stale count is refused with the new one.
// The Church row stays locked until commit, so the count can't change
// between the check and the save.
export async function setChurchSettings(
  db: Database,
  viewer: MemberViewer,
  change: ChurchSettingsChange,
  now: Date,
): Promise<Written<ChurchSettings, "not_church_admin"> | NeedsConfirmation> {
  return db.transaction(async (tx) => {
    const [row] = await adminChurch(tx, viewer).for("update", { of: church });
    if (!row) return refused("not_church_admin");
    const next = change.retentionPeriod;
    if (shortensRetention(row.retentionPeriod, next)) {
      const deletionCount = await dueWithinADay(tx, row.id, next, now);
      if (deletionCount > 0 && change.confirmedDeletionCount !== deletionCount) {
        return { ...refused("retention_change_needs_confirmation"), deletionCount };
      }
    }
    await tx.update(church).set({ retentionPeriod: next }).where(eq(church.id, row.id));
    return { ok: true, value: { retentionPeriod: next } };
  });
}
