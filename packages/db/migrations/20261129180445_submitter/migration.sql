ALTER TABLE "prayer_request" ADD COLUMN "for_submitter" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "prayer_request" ADD COLUMN "submitter_name" text;--> statement-breakpoint
ALTER TABLE "prayer_request" ADD COLUMN "submitter_email" text;--> statement-breakpoint
ALTER TABLE "prayer_request" ADD CONSTRAINT "prayer_request_submitter" CHECK (("for_submitter" or ("submitter_name" is null and "submitter_email" is null)) and ("submitter_email" is null or "submitter_name" is not null));