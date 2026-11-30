CREATE TABLE "rejoin_bar" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"church_id" uuid NOT NULL,
	"email" text NOT NULL,
	"removed_by_member_id" uuid,
	"removed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rejoin_bar_church_email" ON "rejoin_bar" ("church_id","email");--> statement-breakpoint
ALTER TABLE "rejoin_bar" ADD CONSTRAINT "rejoin_bar_church_id_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "church"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rejoin_bar" ADD CONSTRAINT "rejoin_bar_removed_by_member_id_member_id_fkey" FOREIGN KEY ("removed_by_member_id") REFERENCES "member"("id") ON DELETE SET NULL;