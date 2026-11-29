CREATE TABLE "block" (
	"blocker_member_id" uuid,
	"blocked_member_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_pkey" PRIMARY KEY("blocker_member_id","blocked_member_id"),
	CONSTRAINT "block_not_self" CHECK ("blocker_member_id" <> "blocked_member_id")
);
--> statement-breakpoint
CREATE TABLE "church" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"time_zone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"account_id" uuid NOT NULL UNIQUE,
	"church_id" uuid NOT NULL,
	"is_church_admin" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prayer_request" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"team_id" uuid NOT NULL,
	"requester_member_id" uuid,
	"title" text NOT NULL,
	"details" text,
	"answered_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"church_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_membership" (
	"member_id" uuid,
	"team_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_membership_pkey" PRIMARY KEY("member_id","team_id")
);
--> statement-breakpoint
CREATE INDEX "member_church_id_idx" ON "member" ("church_id");--> statement-breakpoint
CREATE INDEX "prayer_request_feed_idx" ON "prayer_request" ("team_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "team_church_id_idx" ON "team" ("church_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_one_default_per_church" ON "team" ("church_id") WHERE "is_default";--> statement-breakpoint
CREATE INDEX "team_membership_team_id_idx" ON "team_membership" ("team_id");--> statement-breakpoint
ALTER TABLE "block" ADD CONSTRAINT "block_blocker_member_id_member_id_fkey" FOREIGN KEY ("blocker_member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "block" ADD CONSTRAINT "block_blocked_member_id_member_id_fkey" FOREIGN KEY ("blocked_member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_account_id_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id");--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_church_id_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "church"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prayer_request" ADD CONSTRAINT "prayer_request_team_id_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prayer_request" ADD CONSTRAINT "prayer_request_requester_member_id_member_id_fkey" FOREIGN KEY ("requester_member_id") REFERENCES "member"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_church_id_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "church"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "team_membership" ADD CONSTRAINT "team_membership_member_id_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "team_membership" ADD CONSTRAINT "team_membership_team_id_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE;