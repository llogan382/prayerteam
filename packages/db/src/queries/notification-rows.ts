// What the notification-list queries share (#22): the entries the viewer
// may see, and their mapping to the API's Notification. An entry shows only
// while its target does: a Prayer Request the viewer can still see, not
// posted by anyone they've Blocked, and nothing by an actor they've Blocked.
import type { Notification } from "@prayerteam/domain";
import { and, eq, isNotNull, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../database.ts";
import { account } from "../schema/auth.ts";
import { member, team } from "../schema/church.ts";
import { comment } from "../schema/comment.ts";
import { notification } from "../schema/notification.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { prayerRequestUpdate } from "../schema/prayer-request-update.ts";
import type { MemberViewer } from "../viewer.ts";
import { notBlockedBy, teamVisibleTo } from "./visibility.ts";
import { allOf } from "./expect.ts";

const actor = alias(member, "actor");
const actorAccount = alias(account, "actor_account");

const entryColumns = {
  id: notification.id,
  kind: notification.kind,
  actorMemberId: notification.actorMemberId,
  actorName: actorAccount.name,
  teamId: team.id,
  teamName: team.name,
  prayerRequestId: notification.prayerRequestId,
  // Read now, so an edit or a removal shows.
  snippet: sql<string | null>`coalesce(${comment.body}, ${prayerRequestUpdate.body}, ${prayerRequest.title})`,
  people: sql<number>`cardinality(${notification.prayedMemberIds})`,
  createdAt: notification.createdAt,
  readAt: notification.readAt,
  position: sql<string>`${notification.createdAt}::text`,
};

function visibleTo(viewer: MemberViewer): SQL {
  // A Member joining is news for Church Admins only, while they're still
  // a Member.
  const joinedVisible = viewer.member.isChurchAdmin ? isNotNull(actorAccount.id) : sql`false`;
  return allOf(
    eq(notification.recipientMemberId, viewer.member.id),
    or(
      isNull(notification.prayerRequestId),
      and(teamVisibleTo(viewer), notBlockedBy(viewer, prayerRequest.requesterMemberId)),
    ),
    // A combined Prayed Mark entry counts many people, so Blocking its
    // latest one doesn't hide it; it never names them.
    or(eq(notification.kind, "prayed"), notBlockedBy(viewer, notification.actorMemberId)),
    or(ne(notification.kind, "member_joined"), joinedVisible),
  );
}

export function visibleEntries(db: Database, viewer: MemberViewer, where?: SQL) {
  return db
    .select(entryColumns)
    .from(notification)
    .leftJoin(prayerRequest, eq(prayerRequest.id, notification.prayerRequestId))
    .leftJoin(team, eq(team.id, prayerRequest.teamId))
    .leftJoin(comment, eq(comment.id, notification.commentId))
    .leftJoin(prayerRequestUpdate, eq(prayerRequestUpdate.id, notification.updateId))
    .leftJoin(actor, eq(actor.id, notification.actorMemberId))
    .leftJoin(actorAccount, eq(actorAccount.id, actor.accountId))
    .where(and(visibleTo(viewer), where));
}

type EntryRow = Awaited<ReturnType<typeof visibleEntries>>[number];

const snippetLength = 80;

function snippetOf(text: string | null): string | null {
  if (text === null) return null;
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > snippetLength ? `${oneLine.slice(0, snippetLength - 1).trimEnd()}…` : oneLine;
}

export function toNotification(row: EntryRow): Notification {
  const prayed = row.kind === "prayed";
  return {
    id: row.id,
    kind: row.kind,
    actor: prayed
      ? null
      : row.actorMemberId && row.actorName !== null
        ? { kind: "member", id: row.actorMemberId, displayName: row.actorName }
        : { kind: "former_member" },
    team: row.teamId && row.teamName !== null ? { id: row.teamId, name: row.teamName } : null,
    prayerRequestId: row.prayerRequestId,
    snippet: snippetOf(row.snippet),
    people: prayed ? row.people : null,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}
