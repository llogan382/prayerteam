CREATE TYPE "email_invite_status" AS ENUM('pending', 'accepted', 'cancelled');--> statement-breakpoint
CREATE TABLE "email_invite" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"church_id" uuid NOT NULL,
	"email" text NOT NULL,
	"carries_church_admin" boolean DEFAULT false NOT NULL,
	"sender_member_id" uuid,
	"token_hash" text UNIQUE,
	"sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" "email_invite_status" DEFAULT 'pending'::"email_invite_status" NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_account_id" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_invite_send" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"invite_id" uuid NOT NULL,
	"sender_member_id" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_invite_superseded_token" (
	"token_hash" text PRIMARY KEY,
	"invite_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "email_invite_one_pending" ON "email_invite" ("church_id","email") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "email_invite_church_created_idx" ON "email_invite" ("church_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "email_invite_send_sender_idx" ON "email_invite_send" ("sender_member_id","requested_at");--> statement-breakpoint
ALTER TABLE "email_invite" ADD CONSTRAINT "email_invite_church_id_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "church"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_invite" ADD CONSTRAINT "email_invite_sender_member_id_member_id_fkey" FOREIGN KEY ("sender_member_id") REFERENCES "member"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "email_invite" ADD CONSTRAINT "email_invite_accepted_account_id_account_id_fkey" FOREIGN KEY ("accepted_account_id") REFERENCES "account"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "email_invite_send" ADD CONSTRAINT "email_invite_send_invite_id_email_invite_id_fkey" FOREIGN KEY ("invite_id") REFERENCES "email_invite"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_invite_send" ADD CONSTRAINT "email_invite_send_sender_member_id_member_id_fkey" FOREIGN KEY ("sender_member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_invite_superseded_token" ADD CONSTRAINT "email_invite_superseded_token_invite_id_email_invite_id_fkey" FOREIGN KEY ("invite_id") REFERENCES "email_invite"("id") ON DELETE CASCADE;