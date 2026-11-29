CREATE TABLE "prayer_request_update" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"prayer_request_id" uuid NOT NULL,
	"author_member_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "prayer_request_update_thread_idx" ON "prayer_request_update" ("prayer_request_id","created_at","id");--> statement-breakpoint
ALTER TABLE "prayer_request_update" ADD CONSTRAINT "prayer_request_update_prayer_request_id_prayer_request_id_fkey" FOREIGN KEY ("prayer_request_id") REFERENCES "prayer_request"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prayer_request_update" ADD CONSTRAINT "prayer_request_update_author_member_id_member_id_fkey" FOREIGN KEY ("author_member_id") REFERENCES "member"("id") ON DELETE SET NULL;