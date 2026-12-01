# prayerteam

## Working loop

Commands and packages: `README.md`. What the README does not say:

- **Environment.** Node 24 and pnpm come first on PATH through the SessionStart hook (`.claude/hooks/`); the machine's default Node is 20, where Vitest fails with `Map.groupBy is not a function`. Tests need the Compose Postgres and Mailpit: `docker compose up -d`.
- **Tight loop.** Run one test file by name: `pnpm --filter @prayerteam/server test thread` (also `@prayerteam/db`, `@prayerteam/api-client`). One Playwright spec, reusing the last web build in `apps/mobile/dist`: `pnpm --filter @prayerteam/mobile test:e2e comments`; run `pnpm export:web` first when app code changed. Finish with `pnpm run ci`, never bare `pnpm ci` (on pnpm 12 that is a clean install that deletes every `node_modules`).
- **Lint.** `pnpm --filter @prayerteam/server lint` lints one package; `eslint --fix` also applies Prettier. Every rule is an error: fix the finding, or disable it on one line with `-- <reason>` (unused disable comments fail too). Husky's pre-commit hook runs lint-staged on what is staged.
- **Contract.** After changing a route, run `pnpm generate` and commit `apps/server/openapi.json` and `packages/api-client/src/schema.ts`.
- **Schema.** After changing `packages/db/src/schema/`, run `pnpm --filter @prayerteam/db db:generate` and commit the new migration folder as generated.
- **Commits.** A PreToolUse hook runs `pnpm fallow` on `git commit` and blocks the commit when it fails. Fix each finding narrowly (`entry`, `ignoreDependencies`, or a `// fallow-ignore-next-line <rule> -- <reason>` comment) and review every change by hand, since an unattended `fallow fix` once deleted real dependencies. When the output says "CRITICAL", find the actual error with `pnpm exec fallow health --format json` (`effective_severity: "error"`); it is usually `maxFileLines` (150).
- **Feature shape.** A slice runs through every layer: Zod schema in `packages/domain` → viewer-scoped query in `packages/db/src/queries` (ADR 0004) → route and `inject()` test in `apps/server` → screen and hooks in `apps/mobile/src` → Playwright spec in `apps/mobile/e2e`. Comments (`git show c2e036a --stat`) is the worked example.
- **Background jobs.** Work after a request goes through the job runner (`apps/server/src/jobs/`), never pg-boss directly: `defineJob` with a payload schema from `packages/domain`, list it in the slice's `jobs`, enqueue with `{ tx }` inside the write's transaction, and in tests run it with `drainJobs(app)` and the controllable clock. Email invites are the worked example: `email-invites/job.ts`, the enqueue in `email-invites/index.ts`, and `test/email-invite-sending.test.ts`.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for llogan382/prayerteam, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
