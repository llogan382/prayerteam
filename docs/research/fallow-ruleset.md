# Fallow configuration and ruleset for the monorepo

Researched 2026-11-27 against primary sources: the Fallow docs (each page has a Markdown version at its path plus `.md`), the Fallow source repo at commit [`4bea2d1`](https://github.com/fallow-rs/fallow/tree/4bea2d1f7efe7839542ddffa281a977c2b969654) (the newest commit on 2026-11-27), and the Expo docs. Context: one Expo Router app on Metro for iOS, Android and web ([ADR 0001](../adr/0001-expo-router-on-metro-for-all-platforms.md)); a Fastify REST/OpenAPI API sharing Zod schemas from `packages/domain` ([ADR 0002](../adr/0002-rest-openapi-code-first-on-fastify.md)); Drizzle in `packages/db` ([ADR 0004](../adr/0004-app-level-permissions-in-viewer-scoped-queries.md)); AWS CDK in `infra` ([ADR 0005](../adr/0005-single-ec2-server-with-in-process-jobs.md)); pnpm 12 + Turborepo.

Labels used below:

- **[source]**: stated by the linked primary source.
- **[code]**: read from Fallow's source at commit `4bea2d1`, or from published package contents.
- **[run]**: observed by running `fallow@3.50.0` against this repo on 2026-11-27, read-only. The cache went to the scratchpad (`FALLOW_CACHE_DIR`) and the configs were passed with `--config` from outside the repo. `git status` was identical before and after.
- **[repo]**: a fact about this repo, with the file path.
- **[synthesis]**: my recommendation or inference. Verify it before relying on it.

Version on 2026-11-27: `fallow` 3.50.0 (npm `latest`). Action tag `v3` and `v3.50.0` both point to commit `57325d871dfae9cf383db5b27a0dec166b885135` (`git ls-remote`) [code].

---

## 1. Recommendation summary

| Concern        | Pick                                                                                                                                                                                                                                               | Why                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file    | One `.fallowrc.jsonc` at the repo root (§4).                                                                                                                                                                                                       | Fallow reads one config at the root, and a config inside a package has no effect on a run from the root ([monorepo guide](https://fallow.tools/docs/guides/monorepo/)) [source]. |
| Plugins        | **No `plugins` / `framework` keys.** Built-in detection already turns on `expo-router`, `react-native`, `vitest`, `playwright`, `drizzle`, `openapi-ts`, `typescript`, `turborepo` and `pnpm` [run].                                               | Plugins turn on from `package.json` dependencies ([built-in plugins](https://fallow.tools/docs/frameworks/built-in/)) [source].                                                  |
| Entry points   | Add only `infra/bin/app.ts` (`entry`) and `packages/api-client/test/**` (`supportEntry`).                                                                                                                                                          | No built-in plugin reads `cdk.json`, and the type-level contract test is run only by `tsc` (§3.3) [run].                                                                         |
| Rules          | Keep Fallow's defaults (structural checks at `error`, cleanup checks at `warn`), with three changes: `complexity-crap: warn`, `policy-violation: off`, `require-suppression-reason: warn`.                                                         | The CRAP score is a static estimate without a coverage file, and it flags 3 short functions today (§3.6) [run].                                                                  |
| Architecture   | **`boundaries` with one zone per workspace**, encoding the ADRs: `domain` imports nothing, `mobile` may import only `domain` and `api-client`, `server` only `domain` and `db`. `coverage.requireAllFiles: true` so a new package must get a zone. | Tested on a scratch copy: an import from `apps/mobile` into `@prayerteam/db` and into `apps/server/src` both failed with `boundary-violation` (§3.5) [run].                      |
| Generated code | Keep `packages/api-client/src/schema.ts` in the dead-code graph, but out of `duplicates` and `health`.                                                                                                                                             | Its only findings are clones inside the generated file (§3.4) [run].                                                                                                             |
| CI             | A separate `fallow` job: the GitHub Action with `command: audit` on pull requests (report-only at first), plus a full `pnpm exec fallow` run once the backlog is zero (§5).                                                                        | `fallow audit` counts only findings that a change adds ([Run fallow in CI](https://fallow.tools/docs/integrations/ci/)) [source].                                                |

Today the repo has **one real finding** under this config: `expo-system-ui` is missing although `app.json` sets `userInterfaceStyle` (§3.2) [run]. So no baseline file is needed. Fix that one finding, then gate.

---

## 2. What Fallow is and how it decides

- **Scope** [source, [overview](https://fallow.tools/docs/)]: one graph of the repository gives dead code (unused files, exports, types, class/enum members), dependency checks (unused, unlisted, misplaced, pnpm catalog and overrides), duplication, health (complexity, CRAP, hotspots), architecture (cycles, boundaries) and more. The bare `fallow` command runs dead-code, dupes and health together [run].
- **Reachability** [source, [entry points](https://fallow.tools/docs/concepts/entry-points/)]: a file is used if an entry point reaches it through imports. Entry points come from `package.json` (`main`, `exports`, `bin`, scripts), from plugins, and from config (`entry`, `supportEntry`, `dynamicallyLoaded`).
- **Exports of entry files** [source, [`includeEntryExports`](https://fallow.tools/docs/reference/config-files/#includeentryexports)]: by default every export of an entry file counts as used. The exception is a file that a plugin `usedExports` rule matches: then only the listed names are credited, so a stray export in a route file is still flagged.
- **Severities** [source, [rules](https://fallow.tools/docs/configuration/rules/)]: `error` fails the run (exit 1), `warn` reports with exit 0, and `off` skips the check. A rule defaults to `error` unless it is in the documented `off` group (for example `private-type-leaks`, `security-*`, `prop-drilling`) or `warn` group (for example `unused-dev-dependencies`, `type-only-dependencies`, the `css-*` rules, `unused-catalog-entries`, `stale-suppressions`, `policy-violation`). `fallow config` prints the resolved table.
- **Overrides** [source, same page]: `overrides[].files` changes a severity for some files. It does not work for project-level rules (`unused-dependencies`, `unlisted-dependencies`, `duplicate-exports`, and others). For those, use `ignoreDependencies` or `workspaces.settings`.
- **Config hygiene** [source, [overview](https://fallow.tools/docs/configuration/overview/)]: an unknown key stops the run with exit 2, and `minimumVersion` makes an older fallow stop with a clear message. Fallow warns about config entries that match nothing or are redundant. That is how I removed two entries from my draft: `**/cdk.out/**` excluded no file, and `apps/server/.better-auth/**` matched no file [run].
- **Precedence** [source, same page]: CLI option, then environment variable, then config file, then default.
- **Monorepo** [source, [workspaces](https://fallow.tools/docs/concepts/workspaces/), [monorepo guide](https://fallow.tools/docs/guides/monorepo/)]: Fallow reads `pnpm-workspace.yaml`, analyzes all packages in one run, and treats an import between workspaces as an ordinary import. `--workspace <name>` and `--changed-workspaces <ref>` scope the report, not the analysis. Here it found all 6 packages with no diagnostic [run]:

  ```text
  @prayerteam/mobile -> apps/mobile
  @prayerteam/server -> apps/server
  @prayerteam/api-client -> packages/api-client (internal dep)
  @prayerteam/db -> packages/db (internal dep)
  @prayerteam/domain -> packages/domain (internal dep)
  @prayerteam/infra -> infra
  ```

- **Install first** [source, [dependencies](https://fallow.tools/docs/analysis/dependencies/)]: a package counts as used when "an installed package that you use needs it as a peer dependency". Fallow cannot see "the `bin` fields and the peer dependencies of packages that are not installed. Run an install before fallow." This matters for Expo (§3.2).

---

## 3. How the architecture maps onto Fallow

### 3.1 Expo Router app (`apps/mobile`)

**Which plugin is active.** The `expo` plugin turns itself off when the project depends on `expo-router`, and `expo-router` takes over ([built-in plugins](https://fallow.tools/docs/frameworks/built-in/)) [source]. In code: `is_enabled_with_deps` requires `expo` and no `expo-router` ([`expo.rs`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/crates/core/src/plugins/expo.rs)) [code]. `fallow list --plugins` here shows `react-native` and `expo-router`, not `expo` [run].

**Route files are entry points** ([`expo_router.rs`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/crates/core/src/plugins/expo_router.rs)) [code]:

- The route root is the `root` option of the `expo-router` config plugin in `app.json`/`app.config.*`. Without it, the root is `src/app` when that directory exists, else `app`. This repo has `src/app` and no `root` option, so the root is `src/app` [repo: `apps/mobile/app.json`].
- Every `src/app/**/*.{ts,tsx,js,jsx}` is an entry point. That covers `_layout`, `index`, groups `(x)`, dynamic `[id]` and `+` files. The used exports are `default`, `ErrorBoundary`, `SuspenseFallback`, `loader`, `generateStaticParams`, `generateMetadata`, `getNavOptions` and `unstable_settings`.
- Special files get their own export lists: `*+api` → HTTP method names (`GET`, `POST`, …); `+native-intent` → `redirectSystemPath`, `legacy_subscribe`; `+middleware` → `default`, `unstable_settings`; `+html` and `+not-found` → `default`.
- Always used: `app.json`, `app.config.*`, `metro.config.*`, `babel.config.*`, `expo-env.d.ts`, `fingerprint.config.js`. Tooling dependencies: `expo`, `expo-router`, `expo-linking`, `expo-server`, `@expo/metro-runtime`.
- Bare names in the `plugins` list of the app config count as used dependencies (config plugins), and a relative name counts as a local plugin file ([`expo.rs`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/crates/core/src/plugins/expo.rs) `add_config_plugins`) [code].

**Cross-check with Expo** [source]:

- "Every file inside the **src/app** directory has a default export that defines a distinct page in your app (except for the special **\_layout** files)". Also: "If you put a non-route inside the **src/app** directory, Expo Router will attempt to treat it like a route" ([core concepts](https://docs.expo.dev/router/basics/core-concepts/)). Fallow treating everything under `src/app` as an entry point therefore matches Expo's own rule.
- `+not-found`, `+html`, `+native-intent` and `+middleware` are the special `+` files ([notation](https://docs.expo.dev/router/basics/notation/)). `ErrorBoundary` is an export of a route ([error handling](https://docs.expo.dev/router/error-handling/)), as is `unstable_settings` ([router settings](https://docs.expo.dev/router/advanced/router-settings/)).
- `package.json` `main` is `expo-router/entry`, and "the initial client file is **src/app/\_layout.tsx**" ([installation](https://docs.expo.dev/router/installation/)). That matches [repo: `apps/mobile/package.json`].
- API routes need `web.output` `"server"` or `"static"` with `apiRoutes` ([API routes](https://docs.expo.dev/router/web/api-routes/)), and `+html` customises the HTML of static rendering ([static rendering](https://docs.expo.dev/router/web/static-rendering/#root-html)). This app uses `"single"` [repo: `apps/mobile/app.json`], so neither applies yet. Fallow would handle both if the output changes.

**Verified on a scratch copy** (repo copied to the scratchpad, `node_modules` symlinked, files added) [run]: `src/app/settings.tsx` with `default`, `unstable_settings` and a stray `export const stray` reported only `stray`. `+html.tsx` with an extra export `other` reported only `other`. `+not-found.tsx` and `(tabs)/_layout.tsx` gave no findings. Today's real routes (`_layout.tsx`, `index.tsx`) are listed as `(expo-router)` entry points [run].

**Platform extensions** [source, [file types](https://fallow.tools/docs/guides/file-types/#react-native-platform-files)]: with the `react-native` or `expo` plugin active, an import of `./Button` makes `Button.tsx`, `.ios`, `.android`, `.native` and `.web` all reachable. "The `expo-router` plugin does not turn on platform files. An Expo Router app gets them through its `react-native` dependency." `apps/mobile` lists `react-native` [repo], and on the scratch copy `src/button.web.tsx` was not reported once `./button` was imported [run]. Resolution also adds the `react-native` and `browser` export conditions when the React Native or Expo plugin is active ([`resolve.conditions`](https://fallow.tools/docs/reference/config-files/#resolve-conditions)) [source].

**Other mobile files** [run]: `metro.config.js` is a `react-native` entry point, and `api-proxy.js` is reached from it and from `e2e/serve.mts`. `playwright.config.mts`, `e2e/*.spec.ts` and `e2e/serve.mts` are Playwright entry points. The Playwright `webServer` command `node ../server/src/main.ts` is also read as an entry. `public/index.html` is not reported. Expo copies `public/` into `dist` on export ([publishing websites](https://docs.expo.dev/guides/publishing-websites/)) [source], and `dist/**` is a built-in ignore ([`ignorePatterns`](https://fallow.tools/docs/reference/config-files/#ignorepatterns)) [source].

### 3.2 The one real finding: `expo-system-ui`

Fallow reports `expo-system-ui` as an **unlisted dependency**, pointing at `apps/mobile/app.json:8` (`"userInterfaceStyle": "automatic"`) [run]. The Expo plugin code adds `expo-system-ui` as a required dependency whenever the app config sets `userInterfaceStyle`, because "Expo warns and ignores the key when the app does not install it" ([`expo.rs`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/crates/core/src/plugins/expo.rs)) [code]. Expo's app config reference confirms it: `userInterfaceStyle` "Requires `expo-system-ui` be installed in your project to work on Android" ([app config](https://docs.expo.dev/versions/latest/config/app/)) [source].

**This is a true positive. Fix it with `npx expo install expo-system-ui` in `apps/mobile`, plus a catalog entry. Don't add it to `ignoreDependencies`.** As it stands, Android ignores `automatic` and stays light [synthesis from the two sources above].

`react-native-screens`, `react-native-safe-area-context` and `@expo/metro-runtime` are listed but never imported, and they are **not** reported in the real repo [run]. Fallow counts them through the peer-dependency closure of installed packages (§2). On the scratch copy, where `node_modules` resolved through symlinks, two of them _were_ reported [run]. So Fallow must run after `pnpm install`, with the real `node_modules`.

### 3.3 Server, packages and infra

- **`apps/server`** [run]: no Fastify plugin exists (the built-in list has none [source]), but none is needed. The scripts give the entry points (`start` → `src/main.ts`, `generate` → `src/generate.ts`, `seed` → `src/seed.ts`, `auth:generate` → `src/auth/schema.config.ts`), and Vitest gives `test/**/*.test.ts`, `vitest.config.ts` and its `globalSetup` file. Fastify plugins are registered by import, so the graph sees them [synthesis].
- **`packages/*`** [run]: the `exports` fields give the entries (`src/index.ts`, `db`'s `src/testing.ts`). The Drizzle plugin adds `drizzle.config.ts` and `src/schema/*`. The openapi-ts plugin and the `generate` script make `packages/api-client/src/schema.ts` an entry point.
- **`infra`** [run]: **`infra/bin/app.ts` is reported as an unused file.** CDK starts it from `cdk.json` (`"app": "node bin/app.ts"`) [repo], and Fallow has no CDK plugin (none in the [built-in list](https://fallow.tools/docs/frameworks/built-in/)) [source]. Fix: `"entry": ["infra/bin/app.ts"]`. I chose `entry` over `supportEntry` because `supportEntry` files drop out in production mode ([`supportEntry`](https://fallow.tools/docs/reference/config-files/#supportentry)) [source]. That would make every `infra/src` file look unused in a `--production` run [synthesis]. The infra tests are Vitest entries already.
- **`packages/api-client/test/contract.ts`** [run]: reported as an unused file. It is a type-level test that only `tsc` runs through `typecheck` [repo: file header, `tsconfig.json` `include`]. Fix: `"supportEntry": ["packages/api-client/test/**/*.ts"]`. It is test code, so it belongs out of production mode [synthesis].
- **Infra props types** [run]: `AppStackProps`, `DataStackProps` and `UserDataOptions` are reported as unused type exports. They are exported interfaces used only in the signatures of exported classes and functions in the same file [repo]. Two fixes are valid:
  - remove `export` (Fallow's default stance);
  - `"ignoreExportsUsedInFile": { "type": true, "interface": true }`, which treats a type export that its own file uses as used "until it becomes completely unreferenced" ([config](https://fallow.tools/docs/reference/config-dead-code/#ignoreexportsusedinfile)) [source]. With that setting, all three findings went away [run].

  **I recommend the setting** [synthesis]. Exporting the props interface of an exported construct is the CDK idiom, and un-exporting it creates exactly what the opt-in [`private-type-leaks`](https://fallow.tools/docs/rules/private-type-leak/) rule flags: a public signature that names a private type. Value exports keep the strict default.

### 3.4 Generated files

| File                                                         | Generator                         | Treatment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/api-client/src/schema.ts`                          | `openapi-typescript` (`generate`) | In `duplicates.ignore` and `health.ignore`. Not in `ignorePatterns`, because `client.ts` imports it and it should stay in the graph [synthesis]. Fallow's [limits](https://fallow.tools/docs/guides/limits/) page offers exactly this split: `ignorePatterns` drops the file, while `duplicates.ignore`/`health.ignore` "when the code must stay in the dead code analysis" [source]. Without it, `fallow dupes` reports 2 clone groups and 5.0% duplication, all inside this file [run]. |
| `apps/server/openapi.json`                                   | `generate`                        | JSON. It shows up only as a script entry, with no findings [run].                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `apps/server/.better-auth/schema.ts`                         | Better Auth CLI                   | Git-ignored [repo: `.gitignore`] and in a hidden directory, so discovery doesn't traverse it. No config needed [run].                                                                                                                                                                                                                                                                                                                                                                     |
| `packages/db/migrations/**`                                  | drizzle-kit                       | SQL and JSON, not analyzed [run].                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `apps/mobile/dist/**`, `cdk.out/**`, `.turbo/**`, `.expo/**` | builds                            | Built-in ignores and `.gitignore` already skip them. Adding `**/cdk.out/**` drew a "redundant" note [run].                                                                                                                                                                                                                                                                                                                                                                                |

### 3.5 Boundaries

With no `boundaries` key, the detector does not run, and Fallow says so in `workspace_diagnostics` (`boundaries-not-configured`) [run]. Zones with `root` are the documented monorepo form ([boundaries](https://fallow.tools/docs/configuration/boundaries/#monorepo-zones)) [source]. The rules encode what the ADRs say:

| Zone                                                         | May import                              | Basis                                                                                                                                                                                                                                            |
| ------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `domain`                                                     | nothing (only `zod`, which is external) | ADR 0002: shared shapes; must stay importable by app and API.                                                                                                                                                                                    |
| `db`                                                         | `domain`                                | ADR 0004: viewer-scoped queries may need domain types.                                                                                                                                                                                           |
| `api-client`                                                 | `domain`                                | ADR 0002: generated client plus shared schemas.                                                                                                                                                                                                  |
| `server`                                                     | `domain`, `db`                          | ADR 0002/0004.                                                                                                                                                                                                                                   |
| `mobile`                                                     | `domain`, `api-client`                  | ADR 0001/0002: the app talks to the API over HTTP only, never to `db` or `server` code.                                                                                                                                                          |
| `mobile-e2e` (`apps/mobile/e2e/**`, `playwright.config.mts`) | `mobile`, `domain`, `db`, `server`      | The Playwright harness, not the app: it prepares its own database (`@prayerteam/db/testing`) and creates each test's Account through the Accounts module, as `apps/server/test` does (#32). Listed before `mobile`, so its files match it first. |
| `infra`                                                      | nothing                                 | ADR 0005: CDK reads deploy files from disk, it doesn't import app code.                                                                                                                                                                          |

- `publicFiles` limits other zones to `src/index.ts` (plus `db`'s `src/testing.ts`), matching each package's `exports` [repo]. That catches a deep import that would bypass the package entry [source: "An import from another zone into a file that is not public is a finding with `reason: "internal_file"`"].
- `coverage.requireAllFiles: true` makes any analyzed file outside every zone a finding. A new `packages/foo` therefore fails until it gets a zone ([zone coverage](https://fallow.tools/docs/configuration/boundaries/#boundary-coverage)) [source]. On the scratch copy, an added `packages/newpkg` was reported as `boundary-coverage` [run].
- Zones are file globs, so `patterns: ["**"]` puts tests (`test/`, `e2e/`) in their package's zone. `apps/server/test` imports `@prayerteam/db/testing`, which `server → db` allows [repo]. Reads through `readFileSync(new URL("../../mobile/app.json"))` and `../../deploy/` are not imports, so they are not checked [repo, synthesis].
- All boundary findings share the `boundary-violation` rule (default `error`) [source]. The current repo has 0 violations [run].
- `rulePacks` (policy rules) are not configured, so I set `policy-violation: off`. Fallow itself suggests that, to "state that the check is not wanted" [run].

### 3.6 Health and duplication

- Defaults: `maxCyclomatic` 20, `maxCognitive` 15, `maxCrap` 30, `maxUnitSize` 60 ([config-health](https://fallow.tools/docs/reference/config-health/)) [source]. Complexity rules default to `error`, so a finding fails `fallow health` and the bare run [source, [rules](https://fallow.tools/docs/configuration/rules/#complexity-rules)].
- Today: no function is over the cyclomatic or cognitive limit. Three functions are over CRAP 30 by static estimate: `onResponse` in `packages/api-client/src/client.ts` (CRAP 56, cyclomatic 7), `apiBaseUrl` in `apps/mobile/src/api.ts` (42) and `fileFor` in `apps/mobile/e2e/serve.mts` (30). Fallow notes: "No coverage file found, so CRAP scores are a static estimate". These three findings alone make `fallow health` exit 1 [run].
- So **`complexity-crap: "warn"`** for now [synthesis]. Mobile code is covered only by Playwright e2e, which the static estimate can't see. The documented way to get measured scores is a Vitest coverage file passed with `--coverage` ([CRAP with Vitest](https://fallow.tools/docs/guides/crap-with-vitest/), not read in detail) [source]. Revisit once `apps/server`, `packages/db` and `infra` emit coverage.
- Hotspots, change coupling and refactoring targets are advisory and don't fail the run [run]. One expected signal: `apps/server/src/app.ts` and `test/openapi.test.ts` change together without an import. The test checks the committed contract (ADR 0002), so this coupling is by design [synthesis].
- Duplication: `duplicates.threshold` defaults to `0`, which "turns the percentage gate off: it is not zero tolerance" ([config-duplication](https://fallow.tools/docs/reference/config-duplication/#duplicates-threshold)) [source]. Built-in duplicate ignores already skip `**/*.test.*` and `**/*.spec.*` (22 files here) [source, run]. With `schema.ts` ignored, duplication is 0 [run]. Leave the threshold at 0 and let `fallow audit`'s `introduced-clone-group` (default `warn`) flag new clones on PRs [synthesis].

### 3.7 Settings considered and not recommended (yet)

| Setting                              | Result here                                                                                                                                                                                                                                                                                                                                                | Why not now                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `includeEntryExports: true`          | 21 findings [run]: unused re-exports in `packages/domain/src/index.ts` (`ProductInfo`, `productInfo`, `FieldError`, `Page`), `db`'s `migrateDatabase` and `DatabaseOptions`, generated `schema.ts` types, and **false positives**: Vitest `globalSetup` `default` exports and `schema.config.ts`'s `auth`, which the Better Auth CLI reads by name [repo]. | Too noisy as a gate. Run `fallow dead-code --include-entry-exports` by hand now and then to trim the `domain`/`db` barrels [synthesis].                                                                                                                                                                                                                                                                                           |
| `production: true` / `--production`  | 5 exports used only by tests (`revokeAllSessions`, `appOrigin`, `ORIGIN_SECRET_HEADER`, `CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST`, `rewriteUri`) [run].                                                                                                                                                                                                       | Exporting for tests is deliberate here. Production mode also turns off `unused-dev-dependencies` ([`production`](https://fallow.tools/docs/reference/config-files/#production)) [source]. Fallow's dependencies page suggests an extra `--production` run in CI for `type-only-dependencies`/`dev-dependencies-in-production` ([dependencies](https://fallow.tools/docs/analysis/dependencies/)). Cheap to add later [synthesis]. |
| `fallow recommend` output            | It proposed `entry: ["src/index.{js,jsx,mjs}", "src/main.{js,jsx,mjs}"]` and `workspaces.patterns` [run].                                                                                                                                                                                                                                                  | No such JS files exist, and the workspace patterns copy `pnpm-workspace.yaml`. It also reported `has_typescript: false` because the root `package.json` doesn't list `typescript` [run]. Ignore both proposals.                                                                                                                                                                                                                   |
| Type-aware analysis (`--type-aware`) | Not run.                                                                                                                                                                                                                                                                                                                                                   | It needs a separate `fallow-type-aware` package at the exact same version, which "brings TypeScript 7" ([type-aware](https://fallow.tools/docs/analysis/type-aware/)) [source]. It mainly confirms class-member and export findings, and this codebase has almost no classes outside CDK. Optional later [synthesis].                                                                                                             |
| `security` rules                     | Off by default; "candidates are unverified and high-noise" (`fallow recommend` rationale) [run].                                                                                                                                                                                                                                                           | Explore with `fallow security` by hand, especially `security-client-server-leak` for the app [synthesis].                                                                                                                                                                                                                                                                                                                         |
| `private-type-leaks`                 | Off by default [source].                                                                                                                                                                                                                                                                                                                                   | Turn on at `warn` in phase 3 (§5). Cheap with `ignoreExportsUsedInFile` set [synthesis].                                                                                                                                                                                                                                                                                                                                          |

---

## 4. Recommended config

File: `.fallowrc.jsonc` at the repo root. `.fallowrc.jsonc` is an accepted name, and the extension tells editors that comments are allowed ([config file names](https://fallow.tools/docs/configuration/overview/#config-file-names)) [source]. Every key below was checked with `fallow config` (no unknown keys or rules) and run against the repo [run].

```jsonc
// .fallowrc.jsonc — fallow (https://fallow.tools/docs/) for the whole monorepo.
// One config at the root; per-package configs are ignored by a root run.
{
  // Local schema matches the installed version (root devDependency).
  "$schema": "./node_modules/fallow/schema.json",
  "minimumVersion": "3.50.0",

  // Agent tooling, not repo code. Hidden dirs aren't traversed anyway; listing
  // them silences the skipped-dotdir diagnostic, which also marked findings
  // "incomplete import graph".
  "ignorePatterns": [".claude/**", ".agents/**"],

  // cdk.json runs `node bin/app.ts`; fallow has no CDK plugin.
  "entry": ["infra/bin/app.ts"],
  // Type-level contract test, run only by `tsc` (typecheck).
  "supportEntry": ["packages/api-client/test/**/*.ts"],

  // A props interface used by an exported construct in the same file stays
  // exported (CDK idiom; un-exporting it would leak a private type).
  "ignoreExportsUsedInFile": { "type": true, "interface": true },

  // A file the parser can't read fails the run instead of silently shrinking the graph.
  "failOnParseError": true,

  // Generated by openapi-typescript: keep it in the import graph, but not in
  // clone or complexity metrics.
  "duplicates": { "ignore": ["packages/api-client/src/schema.ts"] },
  "health": { "ignore": ["packages/api-client/src/schema.ts"] },

  "rules": {
    // Static CRAP estimate until Vitest coverage is wired in; mobile has only e2e tests.
    "complexity-crap": "warn",
    // No rule packs.
    "policy-violation": "off",
    // Every fallow-ignore comment should say why.
    "require-suppression-reason": "warn",
  },

  // ADR 0001/0002/0004/0005 as import rules. One zone per workspace.
  "boundaries": {
    "zones": [
      { "name": "domain", "root": "packages/domain", "patterns": ["**"], "publicFiles": ["src/index.ts"] },
      { "name": "db", "root": "packages/db", "patterns": ["**"], "publicFiles": ["src/index.ts", "src/testing.ts"] },
      { "name": "api-client", "root": "packages/api-client", "patterns": ["**"], "publicFiles": ["src/index.ts"] },
      { "name": "server", "root": "apps/server", "patterns": ["**"] },
      { "name": "mobile", "root": "apps/mobile", "patterns": ["**"] },
      { "name": "infra", "root": "infra", "patterns": ["**"] },
    ],
    "rules": [
      { "from": "domain", "allow": [] },
      { "from": "db", "allow": ["domain"] },
      { "from": "api-client", "allow": ["domain"] },
      { "from": "server", "allow": ["domain", "db"] },
      { "from": "mobile", "allow": ["domain", "api-client"] },
      { "from": "infra", "allow": [] },
    ],
    // A new workspace must get a zone.
    "coverage": { "requireAllFiles": true },
  },
}
```

Result of `fallow --config <this file>` on 2026-11-27 [run]:

```text
✗ 1 unlisted dependency            (dead-code: expo-system-ui)
✓ No code duplication found
⚠ 3 above threshold                (health: the CRAP warnings, exit unaffected)
Failed: dead-code (1 issue)
```

`fallow architecture` with this config: `✓ No issues found` [run].

**Install.** Add `fallow` as a root devDependency through the catalog, because the repo uses `catalogMode: strict` [repo: `pnpm-workspace.yaml`]:

```yaml
# pnpm-workspace.yaml, under catalog:
fallow: 3.50.0
```

```jsonc
// package.json (root), devDependencies
"fallow": "catalog:"
```

The npm package needs Node.js 22 or later ([install](https://fallow.tools/docs/installation/)) [source]. The repo requires Node ≥ 24.12 [repo]. The binary ships as per-platform `optionalDependencies` (`@fallow-cli/<platform>`), and `fallow`'s `package.json` has no install scripts [code: `fallow@3.50.0` package.json]. So it should not need an `allowBuilds` entry under pnpm's strict dependency builds [synthesis; confirm on the first `pnpm install`]. An install that skips optional dependencies has no binary ([install](https://fallow.tools/docs/installation/)) [source].

**Cache.** Fallow writes `.fallow/` in the project root ([global options](https://fallow.tools/docs/cli/global-flags/#incremental-caching)) [source]. A `.fallow/` with a self-ignoring `.gitignore` (`*`) already exists in this repo from an earlier run [repo], so it never shows in git. `fallow init` would also add `.fallow/` to `.gitignore` ([overview](https://fallow.tools/docs/configuration/overview/)) [source]. I did not run `init`, because the hand-written config above replaces it.

---

## 5. CI and rollout

### 5.1 Workflow

The GitHub Action runs `fallow audit`, which "counts only the findings that the change adds", and posts a comment, a **Fallow** check and line annotations. It needs `fetch-depth: 0` and installed dependencies ([GitHub Actions](https://fallow.tools/docs/integrations/ci-github/), [Run fallow in CI](https://fallow.tools/docs/integrations/ci/)) [source]. When the `version` input is omitted, the action uses the `package.json` fallow spec, and "a `catalog:` or `catalog:<name>` spec resolves to the fallow entry of that catalog in pnpm-workspace.yaml" ([`action.yml`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/action.yml)) [code]. Other pieces [source, same pages]:

- `fail-on-issues: false` makes the job report-only;
- `comment: true` needs `pull-requests: write` and `checks: write`;
- SARIF upload needs GitHub Advanced Security on a private repo;
- the action decides pass or fail from `gate_outcomes`, not from the exit code.

A separate job, so it doesn't wait on Postgres or Playwright. The SHA pin follows this repo's convention [repo: `.github/workflows/ci.yml`]:

```yaml
# .github/workflows/ci.yml, new job next to `ci`
fallow:
  runs-on: ubuntu-latest
  permissions:
    contents: read
    pull-requests: write
    checks: write
  steps:
    - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      with:
        fetch-depth: 0
    - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
    - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
      with:
        node-version-file: .nvmrc
        cache: pnpm
    # Fallow reads node_modules (peer deps, bins, package exports).
    - run: pnpm install --frozen-lockfile
    - uses: actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0
      with:
        path: .fallow
        key: ${{ runner.os }}-fallow-${{ hashFiles('pnpm-lock.yaml') }}-${{ github.sha }}
        restore-keys: ${{ runner.os }}-fallow-${{ hashFiles('pnpm-lock.yaml') }}-
    - if: github.event_name == 'pull_request'
      uses: fallow-rs/fallow@57325d871dfae9cf383db5b27a0dec166b885135 # v3.50.0
      with:
        command: audit
        comment: true
        fail-on-issues: false # phase 1 only; delete in phase 2
    # Phase 2: whole-repo gate on every push and PR.
    # - run: pnpm exec fallow --quiet
```

The cache key changes with the lockfile, as the docs suggest ([Run fallow in CI](https://fallow.tools/docs/integrations/ci/#cache-the-analysis)) [source]. The `github.sha` suffix with a prefix restore key is my addition, so each run saves a fresh cache [synthesis].

### 5.2 Rollout

1. **Phase 0 (one PR):** add the config, the catalog entry and the root devDependency. Run `npx expo install expo-system-ui` in `apps/mobile` (§3.2). `pnpm exec fallow` should then exit 0 [synthesis from §4's run].
2. **Phase 1 (a week or two of PRs):** the audit job with `fail-on-issues: false`. Watch the PR comments for false positives, and fix each one with the narrowest tool: `entry`/`supportEntry` for a missed root, `ignoreDependencies` for a package with no import, a `// fallow-ignore-next-line <rule> -- <reason>` comment for one site ([suppress](https://fallow.tools/docs/guides/suppress/), [false positives](https://fallow.tools/docs/guides/false-positives/)) [source]. `fallow dead-code --trace-file <path>` / `--trace-dependency <pkg>` show why a finding appears ([trace a finding](https://fallow.tools/docs/guides/trace-a-finding/)) [source].
3. **Phase 2 (gate):** delete `fail-on-issues: false` and turn on the full `pnpm exec fallow --quiet` step. The full run takes about 0.1 s here [run], and with a zero backlog there is nothing to baseline. If a backlog builds up later, use a baseline instead of loosening rules ([baselines](https://fallow.tools/docs/guides/baselines/)) [source].
4. **Phase 3 (tighten):**
   - `unused-dev-dependencies: "error"` (0 findings today [run]), since the catalog keeps devDependencies deliberate.
   - `private-type-leaks: "warn"`.
   - Wire Vitest coverage into `fallow health --coverage` and set `complexity-crap` back to `error`.
   - Optionally add a `--production` dead-code run for `dev-dependencies-in-production` [synthesis].

Locally: `pnpm exec fallow` (everything), `pnpm exec fallow audit` (only the branch's changes), `pnpm exec fallow list --entry-points` / `--boundaries` to check the config [source: [CLI](https://fallow.tools/docs/cli/)].

---

## 6. False-positive risks specific to this repo

| Risk                                                                                                | Status                                                                                                                                                                                                                                                  | Handling                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A helper component placed inside `src/app`                                                          | Every file there is an entry point [code], so it is **never** reported, even when dead.                                                                                                                                                                 | Follow Expo's rule: non-routes go outside `src/app` ([core concepts](https://docs.expo.dev/router/basics/core-concepts/)) [source]. Fallow then checks them normally.                                                                    |
| A platform-only route (`about.web.tsx` with no `about.tsx`)                                         | Fallow doesn't check this. Expo supports platform extensions in `src/app` "only if a **non-platform version** also exists" ([platform-specific modules](https://docs.expo.dev/router/advanced/platform-specific-modules/)) [source].                    | Not a Fallow concern. Catch it in review or with the Expo dev server [synthesis].                                                                                                                                                        |
| A dead platform variant (`Button.ios.tsx` no longer wanted)                                         | Never reported while `./Button` is imported, because all siblings become reachable [source].                                                                                                                                                            | Accept it.                                                                                                                                                                                                                               |
| Config plugin, font or native-only package with no JS import                                        | Credited from the app config `plugins`, font paths and `expo-module.config.json` autolinking ([`expo_packages.rs`](https://github.com/fallow-rs/fallow/blob/4bea2d1f7efe7839542ddffa281a977c2b969654/crates/core/src/plugins/expo_packages.rs)) [code]. | Covered, but only when installed. Always install first.                                                                                                                                                                                  |
| Peer-only RN deps (`react-native-screens`, `react-native-safe-area-context`, `@expo/metro-runtime`) | Not reported in the real repo, but reported when `node_modules` was not the real install [run].                                                                                                                                                         | Run Fallow only after `pnpm install` in the same checkout.                                                                                                                                                                               |
| `app.config.ts` that computes values (if the app moves off `app.json`)                              | Plugins read config as static syntax and "do not run the file" ([limits](https://fallow.tools/docs/guides/limits/#conditional-exports-and-build-time-transforms)) [source].                                                                             | Keep `plugins` and the `expo-router` `root` as literals. Otherwise add `entry`/`ignoreDependencies` [synthesis].                                                                                                                         |
| CDK app entry                                                                                       | Missed (no CDK plugin) [run].                                                                                                                                                                                                                           | `entry` (§3.3). A new `bin/*.ts` CDK app would need adding too.                                                                                                                                                                          |
| Better Auth CLI reading `export const auth`                                                         | Credited today, because `schema.config.ts` is a script entry and its exports count as used [run].                                                                                                                                                       | It becomes a false positive only with `includeEntryExports` (§3.7). Then add an `ignoreExports` rule for that file.                                                                                                                      |
| Vitest `globalSetup` default exports                                                                | Same as above: fine by default, reported with `includeEntryExports` [run].                                                                                                                                                                              | Same.                                                                                                                                                                                                                                    |
| `.claude/worktrees/*` (agent worktrees, full repo copies) [repo]                                    | Hidden, so not traversed, but they triggered an "incomplete import graph" caveat on every finding [run].                                                                                                                                                | `ignorePatterns` (§4).                                                                                                                                                                                                                   |
| Generated `schema.ts`                                                                               | Clones and complexity noise [run].                                                                                                                                                                                                                      | `duplicates.ignore` / `health.ignore` (§3.4).                                                                                                                                                                                            |
| Server-only imports in app code (for example `better-auth` server modules in `apps/mobile`)         | Not a dead-code issue.                                                                                                                                                                                                                                  | The `mobile` boundary blocks imports of `server`/`db` files. A _package_ import (for example `better-auth` itself) is outside the zones, so it is not blocked. `@better-auth/expo` is the documented client path (ADR 0003) [synthesis]. |

---

## 7. Not verified / open questions

- **`fallow audit` was not run locally.** It analyzes the merge base in a separate worktree (the audit page mentions a "merge-base worktree diff"; [audit](https://fallow.tools/docs/cli/audit/)) [source], which may write under `.git`. I stayed read-only. Phase 1 is the check.
- **The GitHub Action end to end** (comment, check, `catalog:` version resolution) was read from `action.yml` and the docs, not exercised [code, source].
- **No `allowBuilds` entry needed for `fallow`** under `strictDepBuilds`. The package has no install scripts [code], but I did not run `pnpm install` with it.
- **The Expo Router plugin when the app config sets `root`:** read from code and its unit tests, not run, because this repo uses the default `src/app` [code].
- **Vitest coverage → measured CRAP:** the guide exists ([CRAP with Vitest](https://fallow.tools/docs/guides/crap-with-vitest/)), but I didn't read it in depth or try it.
- **Type-aware mode with this repo's TS 7 setup:** not tried (§3.7).
- The doc pages carry no version stamp. Claims are as of the docs served on 2026-11-27, which match `fallow` 3.50.0 by behaviour [run].
