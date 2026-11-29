CREATE TABLE "prayed_mark" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"prayer_request_id" uuid NOT NULL,
	"member_id" uuid,
	"mark_count" integer DEFAULT 1 NOT NULL,
	"last_marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prayed_mark_count_positive" CHECK ("mark_count" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "prayed_mark_one_per_member" ON "prayed_mark" ("prayer_request_id","member_id");--> statement-breakpoint
ALTER TABLE "prayed_mark" ADD CONSTRAINT "prayed_mark_prayer_request_id_prayer_request_id_fkey" FOREIGN KEY ("prayer_request_id") REFERENCES "prayer_request"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prayed_mark" ADD CONSTRAINT "prayed_mark_member_id_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE SET NULL;