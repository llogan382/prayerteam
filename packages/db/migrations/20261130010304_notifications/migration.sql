CREATE TABLE "following" (
	"member_id" uuid,
	"prayer_request_id" uuid,
	"is_following" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "following_pkey" PRIMARY KEY("member_id","prayer_request_id")
);
--> statement-breakpoint
CREATE TABLE "muted_team" (
	"member_id" uuid,
	"team_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "muted_team_pkey" PRIMARY KEY("member_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"recipient_member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"actor_member_id" uuid,
	"prayer_request_id" uuid,
	"comment_id" uuid,
	"update_id" uuid,
	"prayed_member_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"pushed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notification_target" CHECK (("kind" = 'member_joined') = ("prayer_request_id" is null))
);
--> statement-breakpoint
CREATE TABLE "notification_settings" (
	"member_id" uuid PRIMARY KEY,
	"new_prayer_requests_push" boolean DEFAULT true NOT NULL,
	"followed_activity_push" boolean DEFAULT true NOT NULL,
	"prayers_for_my_requests_push" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_token" (
	"token" text PRIMARY KEY,
	"account_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "following_prayer_request_id_idx" ON "following" ("prayer_request_id");--> statement-breakpoint
CREATE INDEX "notification_list_idx" ON "notification" ("recipient_member_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notification_created_at_idx" ON "notification" ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_one_unread_prayed" ON "notification" ("recipient_member_id","prayer_request_id") WHERE "kind" = 'prayed' and "read_at" is null;--> statement-breakpoint
CREATE INDEX "push_token_account_id_idx" ON "push_token" ("account_id");--> statement-breakpoint
CREATE INDEX "push_token_session_id_idx" ON "push_token" ("session_id");--> statement-breakpoint
ALTER TABLE "following" ADD CONSTRAINT "following_member_id_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "following" ADD CONSTRAINT "following_prayer_request_id_prayer_request_id_fkey" FOREIGN KEY ("prayer_request_id") REFERENCES "prayer_request"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "muted_team" ADD CONSTRAINT "muted_team_member_id_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "muted_team" ADD CONSTRAINT "muted_team_team_id_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_recipient_member_id_member_id_fkey" FOREIGN KEY ("recipient_member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_actor_member_id_member_id_fkey" FOREIGN KEY ("actor_member_id") REFERENCES "member"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_prayer_request_id_prayer_request_id_fkey" FOREIGN KEY ("prayer_request_id") REFERENCES "prayer_request"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_comment_id_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "comment"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_update_id_prayer_request_update_id_fkey" FOREIGN KEY ("update_id") REFERENCES "prayer_request_update"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_member_id_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_account_id_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_session_id_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "session"("id") ON DELETE CASCADE;