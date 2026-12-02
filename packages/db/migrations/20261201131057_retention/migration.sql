CREATE TYPE "retention_period" AS ENUM('six_months', 'one_year', 'two_years', 'never');--> statement-breakpoint
ALTER TABLE "church" ADD COLUMN "retention_period" "retention_period" DEFAULT 'one_year'::"retention_period" NOT NULL;--> statement-breakpoint
CREATE INDEX "prayer_request_archived_at_idx" ON "prayer_request" ("archived_at") WHERE "archived_at" is not null;