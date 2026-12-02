# @prayerteam/db

The Drizzle schema, the committed SQL migrations, the viewer-scoped queries (`src/index.ts`, ADR 0004), the system entry for background jobs (`src/system.ts`) and the real-Postgres test harness (`src/testing.ts`).

## Rules for new tables

- **Cascade from a Prayer Request.** The retention purge (ADR 0008, #35) hard-deletes Archived Prayer Requests and must leave nothing behind. Every column that references `prayer_request.id` uses `ON DELETE CASCADE`, as Updates, Comments, Prayed Marks, Following and notifications do.
- **Report snapshots are the exception.** A Report's snapshot outlives the Prayer Request (kept until the Report is resolved, then 1 year), so it holds copied text and plain identifiers and never references the `prayer_request` row.
- A spec that adds a table hanging off a Prayer Request also adds a case to the purge tests in `apps/server/test/retention-purge.test.ts`.
