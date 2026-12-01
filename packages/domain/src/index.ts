// Shared Zod schemas and types for the app and the API, consumed as TypeScript source.
// Erasable-only syntax and explicit `.ts` import extensions, so Node can strip types (research doc §4.3).
export { ProductInfo, productInfo, productName, productTagline } from "./product.ts";
export { HealthResponse, MetaResponse, ReadyResponse } from "./meta.ts";
export { Account, BlockedMember, BlockList, MeResponse, Member, Team, TeamList } from "./church.ts";
export { AccountDeletion } from "./account-deletion.ts";
export { ChurchMember, ChurchMemberList, RejoinBar, RejoinBarList } from "./church-members.ts";
export { FieldError, Problem, problem, problemContentType, type ProblemOptions } from "./problem.ts";
export { isProblemStatus, ProblemCode, problemCodes } from "./problem-catalogue.ts";
export { minPasswordLength } from "./password.ts";
export { normaliseEmail } from "./email.ts";
export { ListQuery, Page } from "./pagination.ts";
export { PlaceholderItem, PlaceholderItemPage } from "./placeholder.ts";
export {
  AppPlatform,
  AppVersion,
  appPlatformHeader,
  appPlatforms,
  appVersionHeader,
  compareAppVersions,
  MinimumVersions,
} from "./app-version.ts";
export {
  NewPrayerRequest,
  PrayerRequest,
  PrayerRequestAuthor,
  PrayerRequestCounts,
  PrayerRequestFeedQuery,
  PrayerRequestLatestUpdate,
  PrayerRequestPage,
  PrayerRequestPrayers,
  PrayerRequestState,
  PrayerRequestSubmitter,
  prayerRequestLimits,
  prayerRequestStates,
} from "./prayer-request.ts";
export {
  Notification,
  NotificationEvent,
  NotificationKind,
  notificationKinds,
  NotificationPage,
  NotificationSettings,
  notificationText,
  PushToken,
  UnreadCount,
} from "./notification.ts";
export { commentLimits, NewComment, NewUpdate, ThreadEntry, ThreadPage, updateLimits } from "./thread.ts";
export {
  AcceptedEmailInvite,
  AcceptNewEmailInvite,
  DisplayName,
  EmailInvitePage,
  EmailInviteSummary,
  EmailInviteView,
  emailInviteExpiry,
  NewEmailInvite,
  SendEmailInviteJobPayload,
  termsVersion,
} from "./email-invite.ts";
export {
  ChurchSettings,
  ChurchSettingsChange,
  deletionDate,
  RetentionPeriod,
  RetentionPreview,
  RetentionPreviewQuery,
  RetentionPurgeJobPayload,
  retentionMonths,
  retentionPeriods,
  shortensRetention,
} from "./retention.ts";
