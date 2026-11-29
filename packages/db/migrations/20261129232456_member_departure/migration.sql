ALTER TABLE "member" ADD COLUMN "departed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "member" ALTER COLUMN "account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_departed_has_no_account" CHECK (("account_id" is null) = ("departed_at" is not null));--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_departed_is_not_admin" CHECK ("departed_at" is null or not "is_church_admin");