// The package's public face (ADR 0004): the viewer and the viewer-scoped
// queries. Team data's tables are not exported, so the server can reach it
// only through these. Better Auth gets its own tables, and nothing else.
import { account, credential, rateLimit, session, verification } from "./schema/auth.ts";

export const authSchema = { account, credential, rateLimit, session, verification };
export {
  type Connection,
  createDatabase,
  localDatabaseUrl,
  poolConfig,
  type Database,
  type DatabaseOptions,
  type Transaction,
} from "./database.ts";
export { rotatingConnection, type ConnectionTarget, type SecretLogin } from "./rotating-connection.ts";
export { migrateDatabase } from "./migrate.ts";
export { loadViewer, type MemberViewer, type Viewer, type ViewerMember } from "./viewer.ts";
export { listTeams } from "./queries/teams.ts";
export type { FeedPosition } from "./queries/prayer-request-rows.ts";
export { getPrayerRequest, prayerRequestCounts, teamFeed } from "./queries/prayer-requests.ts";
export { changePrayerRequest, postPrayerRequest, type RequesterChange } from "./queries/prayer-request-writes.ts";
export { leavePrayedMark } from "./queries/prayed-marks.ts";
export { deleteComment, postComment } from "./queries/comments.ts";
export { deleteUpdate, postUpdate } from "./queries/updates.ts";
export { requestThread } from "./queries/thread.ts";
export { setFollowing } from "./queries/following.ts";
export {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unreadNotificationCount,
} from "./queries/notifications.ts";
export { getNotificationSettings, setNotificationSettings } from "./queries/notification-settings.ts";
export { registerPushToken, removePushToken } from "./queries/push-tokens.ts";
export type { Refused, Written } from "./queries/outcome.ts";
export { weeklySummary, type WeeklySummary, type WeeklySummaryEntry } from "./queries/weekly-summary.ts";
export { blockMember, listBlocks, unblockMember } from "./queries/blocks.ts";
export { leaveChurch } from "./queries/member-exit.ts";
export { deleteAccount } from "./queries/account-deletion.ts";
export { listChurchMembers, removeFromChurch, type RemoveRefusal } from "./queries/church-members.ts";
export { liftRejoinBar, listRejoinBars } from "./queries/rejoin-bars.ts";
export { removeFromTeam, type TeamRemovalRefusal } from "./queries/team-removal.ts";
export { sendEmailInvite, type SendRefusal } from "./queries/email-invites.ts";
export { resendEmailInvite } from "./queries/email-invite-resend.ts";
export type { SendLimits } from "./queries/email-invite-rows.ts";
export { cancelEmailInvite, listEmailInvites, type InvitePosition } from "./queries/email-invite-list.ts";
export {
  getChurchSettings,
  retentionPreview,
  setChurchSettings,
  type NeedsConfirmation,
} from "./queries/church-settings.ts";
