# Type checking, linting and build toolchain for the monorepo

> **Superseded in part (#18, #29).** The type-check, lint, format and editor sections (§1's first three rows, §2, §3, §5.4–5.6, §6 and §7) are superseded by #18's decision: ESLint 9 flat config with `eslint-config-expo` and Prettier run through ESLint, and `tsc` on TypeScript ~6.0.3 as Expo SDK 58 pins it. Oxc (oxlint, oxfmt) is not used. The build and Node sections (§4, and the type-stripping caveats in §8) still apply. What #29 found while setting up #18's toolchain is in §10.

Researched 2026-11-26 against primary sources (official docs, release posts, npm registry metadata, published package source). Context: one Expo Router app on Metro for iOS, Android and web ([ADR 0001](../adr/0001-expo-router-on-metro-for-all-platforms.md)); a Fastify REST/OpenAPI API sharing Zod schemas from `packages/domain` ([ADR 0002](../adr/0002-rest-openapi-code-first-on-fastify.md)); a single EC2 box running Docker ([ADR 0005](../adr/0005-single-ec2-server-with-in-process-jobs.md)); pnpm + Turborepo (ADR 0001). No app code exists yet.

Labels used below:

- **[source]**: stated by the linked primary source.
- **[pkg]**: read from published npm metadata or package contents (`npm view` / `npm pack`) on 2026-11-26.
- **[synthesis]**: my recommendation or inference. Verify it before relying on it.

Versions current on 2026-11-26 [pkg]: `typescript` 7.0.2 (`latest`), 7.1.0-beta (`beta`); `expo` 58.0.26; `eslint-config-expo` 58.0.4; `oxlint` 1.95.0; `oxlint-tsgolint` 7.0.2008; `oxfmt` 0.80.0; `eslint-plugin-oxlint` 1.95.0; `pnpm` 12.23.0; `turbo` 2.11.13; Node LTS 26.13.1 "Lithium" and 24.22.3 "Krypton" ([nodejs.org/dist/index.json](https://nodejs.org/dist/index.json)).

---

## 1. Recommendation summary

| Concern       | Pick                                                                                                                                                                                                     | Why                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type checking | **TypeScript 7 (`tsc`, native Go)**, run per package as `tsc --noEmit` through Turborepo. No project references.                                                                                         | TS 7.0 is GA (2026-07-08) and typically 8-12x faster on full builds than 6.0 ([TS 7.0 post](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)). Turborepo advises against project references and gives a `check-types` recipe ([Turborepo TS guide](https://turborepo.dev/docs/guides/tools/typescript)). Nothing on the planned stack needs the TS JS API, so we don't need TS 6 at all (see §2.3). |
| Linting       | **oxlint** at the repo root, with the `typescript`, `react`, `import` and `jsx-a11y` plugins. **Type-aware rules via `oxlint-tsgolint`**, with Expo's 3 custom rules loaded as a JS plugin. No ESLint.   | 50-100x faster than ESLint ([oxlint docs](https://oxc.rs/docs/guide/usage/linter)). Type-aware linting was declared stable 2026-07-22 and covers 59 of 61 typescript-eslint type-aware rules ([blog](https://oxc.rs/blog/2026-07-22-type-aware-linting-stable)). `eslint-config-expo` is mostly core, React and TS rules that oxlint reimplements natively (§3.3).                                                       |
| Formatting    | **oxfmt** (beta), or Prettier if beta is unacceptable.                                                                                                                                                   | Passes 100% of Prettier's JS/TS conformance tests and is more than 30x faster ([Oxfmt Beta](https://oxc.rs/blog/2026-02-24-oxfmt-beta)). Same VS Code extension as oxlint. Still pre-1.0 (0.80.0) [pkg].                                                                                                                                                                                                                 |
| App build     | **Expo CLI / Metro / EAS** as Expo ships them. Shared packages are consumed as TypeScript source ("just-in-time"). Optionally try the experimental oxc-based "Noxcturnal" transformer.                   | Metro auto-configures monorepos from SDK 52 ([Expo monorepos](https://docs.expo.dev/guides/monorepos/)). SDK 58's experimental Rust transformer about doubles cold bundling ([SDK 58](https://expo.dev/changelog/sdk-58)).                                                                                                                                                                                               |
| Server build  | **No compile step.** Run `node src/main.ts` with Node's built-in type stripping (Stable since v24.12/v25.2), written in erasable-only syntax. Fall back to a bundler only if packaging forces it (§4.2). | Node docs mark type stripping "Stability: 2 - Stable" ([Node TS docs](https://nodejs.org/api/typescript.html)). This removes a whole build artefact and its CI compute.                                                                                                                                                                                                                                                  |
| Workspace     | **pnpm 12** (isolated `node_modules`, the default), with **catalogs** for shared versions, plus **Turborepo** for task graph and caching.                                                                | Expo supports isolated installs from SDK 54 ([Expo monorepos](https://docs.expo.dev/guides/monorepos/)).                                                                                                                                                                                                                                                                                                                 |
| CI            | One job: `pnpm install --frozen-lockfile`, then `turbo run check-types` and root `lint` / `format` in parallel, with `actions/cache` on `.turbo`.                                                        | Turborepo documents `actions/cache` on `.turbo` as an alternative to Remote Cache ([Turborepo GH Actions](https://turborepo.dev/docs/guides/ci-vendors/github-actions)).                                                                                                                                                                                                                                                 |

The resulting loop is: oxlint + oxfmt (Rust, seconds) → `tsc` 7 (Go, parallel checkers) → Metro/EAS for the app; no build for the server. The one JS-based tool left in the lint path is Expo's tiny rule plugin, which runs in oxlint's JS plugin host.

---

## 2. Type checking

### 2.1 TypeScript 7 status (as of 2026-11-26)

- **TS 7.0 is the `latest` stable release** (7.0.2, published 2026-07-08 [pkg]). The npm `typescript` package now ships native per-platform binaries and a `tsc` bin [pkg]. Announcement: [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) (2026-07-08).
- **Performance** [source, TS 7.0 post]: "typically yield[s] speedups between 8x and 12x on full builds", with 6-26% less memory. Defaults are `--checkers 4`. `--builders <n>` parallelises `tsc -b` and multiplies with `--checkers`. `--singleThreaded` exists for constrained environments.
- **No JS API in 7.0** [source]: "While TypeScript 7.0 is here, it does not ship with an API." Tools that need the 6.0 API (typescript-eslint, Volar) should use `@typescript/typescript6`, which provides `tsc6` and re-exports the 6.0 API. That package is on npm at 6.0.2 [pkg]. The post also suggests npm aliases so `typescript` resolves to 6.0 for tools and a "`@typescript/native`" alias points to 7.0. **Note:** `@typescript/native` is not a real npm package (404 [pkg]); it is only the alias name in the post's example.
- **TS 7.1 Beta** (2026-10-20) ships a new programmatic API (`typescript/sync`, `typescript/async`, …). It also brings faster `tsc -b` scheduling, with RC "in about a month" and final "shortly thereafter" ([TS 7.1 Beta](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/)). As of today 7.1 is still beta (`beta` tag 7.1.0-beta [pkg]).
- **typescript-go repo**: now a completed staging repo, "permanently archived in September 2026". Development continues in microsoft/TypeScript. Its status table lists type checking, emit, declaration emit, watch, build mode/project references, incremental and JSDoc as "done", the language service as "in progress", and the API as "not ready" ([microsoft/typescript-go README](https://github.com/microsoft/typescript-go)). `@typescript/native-preview` (`tsgo`) is now superseded by `typescript@7`, whose command is `tsc` from the RC on (same README). Don't adopt `native-preview`.
- **The TS docs site lags.** The [Performance wiki](https://github.com/microsoft/TypeScript/wiki/Performance) still calls the Go port "in preview". The devblog and npm are authoritative here.

### 2.2 Breaking config changes that shape our tsconfigs (TS 6.0 → 7.0)

From the [TS 6.0](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/) and [TS 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) posts [source]:

- New defaults: `strict: true`, `module: esnext`, `noUncheckedSideEffectImports: true`, `rootDir: ./` (the tsconfig's directory), and **`types: []`**. Global `@types` packages are no longer auto-included, so the server must list `"types": ["node"]`.
- Hard errors in 7.0: `baseUrl`; `moduleResolution: node`/`node10`/`classic`; `target: es5`; AMD/UMD/System modules; `esModuleInterop: false`. Passing file paths on the CLI when a `tsconfig.json` is present is also an error.
- **Expo's base config is already TS 7-clean** [pkg]. `expo@58.0.26/tsconfig.base.json` sets `module: "preserve"`, `moduleResolution: "bundler"`, `customConditions: ["react-native"]`, `noEmit`, `skipLibCheck`, `allowJs`, `jsx: "react-jsx"`, `target: "ESNext"` and `lib: ["DOM","ESNext"]`. It sets no `baseUrl` and no `strict` (TS 7 defaults it to true anyway).
- **Contradiction to note:** the [Expo TypeScript guide](https://docs.expo.dev/guides/typescript/) still shows `"baseUrl": "."` in its path-alias example. That is a hard error in TS 7, and oxlint's type-aware mode also rejects `baseUrl` ([oxlint type-aware](https://oxc.rs/docs/guide/usage/linter/type-aware.html)). Use `paths` alone (relative to the tsconfig), as the TS 7.0 post directs.

### 2.3 Does anything on our stack need TypeScript 6?

- **Expo CLI**: checks only that `typescript/package.json` and `@types/react/package.json` resolve, and it does not pin a version. It does not call the TS API in that prerequisite check (`@expo/cli@58.1.21` `build/src/start/doctor/typescript/TypeScriptProjectPrerequisite.js` [pkg]). Metro transpiles with Babel (`babel-preset-expo`) rather than `tsc` ([Metro config docs](https://docs.expo.dev/versions/latest/config/metro/)). **No official Expo statement on TS 7 support was found.** The [SDK 58 changelog](https://expo.dev/changelog/sdk-58) doesn't mention TypeScript versions. Verify with `expo-doctor` once the app exists.
- **Linting**: oxlint/tsgolint embed their own TS 7 ("No separate TypeScript install is needed", [type-aware](https://oxc.rs/docs/guide/usage/linter/type-aware.html)). We avoid typescript-eslint, so the TS 6 API is not needed.
- **Codegen (`openapi-typescript`)** [synthesis, unverified]: if it imports the `typescript` API at runtime, it would break on 7.0. Check its dependencies when adding it, and use `@typescript/typescript6` scoped to that package if needed.
- **Editor**: the TS 7 language server ships as the VS Code extension `TypeScriptTeam.native-preview`, with built-in VS Code support promised "in the coming weeks" (TS 7.0 post, July 2026). **I could not confirm from VS Code release notes whether TS 7 is now VS Code's built-in default.** Check [code.visualstudio.com/updates](https://code.visualstudio.com/updates).

### 2.4 How to structure checking

- **Use per-package `tsc --noEmit` with no project references** [source: Turborepo]. "We don't recommend using TypeScript Project References", because they add a config point and a second caching layer. Turborepo's recipe uses a `topo` transit task so `check-types` runs in parallel and still invalidates when a dependency's source changes ([Turborepo TS guide](https://turborepo.dev/docs/guides/tools/typescript)).
- **Why not `tsc -b` with `composite`** [synthesis]: references need `composite` (which forces `declaration`) and `.d.ts` outputs ([project references handbook](https://www.typescriptlang.org/docs/handbook/project-references.html)). They also add editor caveats before the first build. Expo's base sets `noEmit`. With only ~3 packages and TS 7's speed, the extra outputs cost more than they save. Revisit if `check-types` gets slow. TS 7.1 improves `tsc -b` scheduling (7.1 Beta post).
- **`incremental`**: saves state in `.tsbuildinfo`, so later runs recheck only what changed ([tsconfig ref](https://www.typescriptlang.org/tsconfig/#incremental)). TS 7 lists incremental as "done" (typescript-go README). **Unverified for TS 7:** that `incremental` + `noEmit` writes a usable `.tsbuildinfo` the way 5.x did. Test it, and if it works, make the buildinfo a Turborepo task output.
- **Performance-wiki settings that apply** ([TS Performance wiki](https://github.com/microsoft/TypeScript/wiki/Performance)) [source]: explicit `types`, tight `include` that excludes `node_modules` and hidden folders, and `skipLibCheck` (the wiki warns it can "hide misconfiguration"; Expo's base enables it). Use `--extendedDiagnostics` and `--generateTrace` to profile.
- **Typed routes in CI** [source]: Expo Router typed routes are "in beta and not enabled by default". They are generated when the dev server starts. In CI, run `npx expo customize tsconfig.json` before `tsc`. `expo-env.d.ts` is git-ignored, and the `.expo` include entries "are required" ([typed routes](https://docs.expo.dev/router/reference/typed-routes/)). Make that a `generate` dependency of the app's `check-types`.
- **React Native Strict TypeScript API**: default since RN 0.87, with a `customConditions` opt-out that the [SDK 58 changelog](https://expo.dev/changelog/sdk-58) says will be removed after RN 0.89. Adopt the strict API from day one.
- **Overlap with `oxlint --type-check`** [source]: oxlint can report compiler errors from the same program it lints, but only "in files Oxlint lints"; "To check the whole project, run `tsc --noEmit` separately" ([type-aware](https://oxc.rs/docs/guide/usage/linter/type-aware.html)). Keep `tsc` as the source of truth for types.

---

## 3. Linting and formatting

### 3.1 oxlint: what it is and its status

- 870+ rules, 50-100x faster than ESLint by its own benchmarks; JS plugins are "alpha" ([oxlint overview](https://oxc.rs/docs/guide/usage/linter)) [source]. Version 1.95.0, released 2026-11-23 ([releases](https://github.com/oxc-project/oxc/releases)).
- **Config** ([config docs](https://oxc.rs/docs/guide/usage/linter/config.html)) [source]: `.oxlintrc.json`/`.jsonc` or `oxlint.config.ts`/`.mts`, one per directory. The TS config needs the Node `oxlint` package and Node ≥22.18 or ≥24. Default category is `correctness`. **Setting `plugins` replaces the defaults** (`eslint`, `typescript`, `unicorn`, `oxc`), so list them all. `options.typeAware`, `options.typeCheck` and `options.maxWarnings` are root-config-only.
- **Nested config** ([nested config](https://oxc.rs/docs/guide/usage/linter/nested-config.html)) [source]: the nearest config wins, configs "are not automatically merged", and children `extends` the root. Only `rules`, `plugins` and `overrides` are extendable. A child that omits `plugins` re-adds the default plugins.
- **Built-in plugins** ([plugins](https://oxc.rs/docs/guide/usage/linter/plugins.html)) [source]: `react` covers eslint-plugin-react, react-hooks, react-refresh and the React Compiler rules. Also available: `import`, `jsx-a11y`, `node` (eslint-plugin-n), `promise`, `vitest`/`jest`, `react-perf`. **There is no built-in react-native plugin.**

### 3.2 Type-aware linting

- **Stable** since 2026-07-22 with tsgolint v7, which "tracks TypeScript v7.0.2" and ships 59 of 61 typescript-eslint type-aware rules. It is 12-18x faster than ESLint + typescript-eslint on their benchmarks. Install: `pnpm add -D oxlint oxlint-tsgolint@7` ([Type-Aware Linting Stable](https://oxc.rs/blog/2026-07-22-type-aware-linting-stable)). The docs page now says 60 of 62 ([type-aware](https://oxc.rs/docs/guide/usage/linter/type-aware.html)), so the counts differ slightly between the blog and the docs.
- **tsrs** (Rust port of TS) is an alternative backend, "up to 5x" faster than tsgolint ([tsrs post](https://oxc.rs/blog/2026-11-17-faster-type-aware-linting-with-tsrs), 2026-11-17). Oxlint uses it automatically if it is installed. The npm version is `7.1.0-beta.tsrs5` [pkg] and the post asks for feedback "to work to a more stable release". **Recommendation [synthesis]: stay on `oxlint-tsgolint` until tsrs leaves beta.**
- **Monorepo requirements** [source, type-aware docs]: build dependent packages so their `.d.ts` exist, and keep the root tsconfig at `"files": []`. Our just-in-time packages export source, so there is nothing to build. Turborepo's oxc guide says that if dependencies must build first, run `turbo run build && turbo run lint` or use per-package lint tasks ([Turborepo oxc guide](https://turborepo.dev/docs/guides/tools/oxc)).

### 3.3 What we'd lose by dropping `eslint-config-expo`

Expo's official path is ESLint flat config via `npx expo lint` + `eslint-config-expo` (flat by default since SDK 53). Its guide doesn't mention oxlint or Biome ([Expo ESLint guide](https://docs.expo.dev/guides/using-eslint/)) [source]. So **oxlint is not Expo's documented path; it is our choice.**

Contents of `eslint-config-expo@58.0.4` [pkg]: it depends on `@typescript-eslint/*` 8.59, `eslint-plugin-import`, `eslint-plugin-react`, `eslint-plugin-react-hooks` 7 and `eslint-plugin-expo` 1.2.1. Rules are core (`no-undef`, `no-dupe-keys`, `no-var`, …), `react/*`, a few `@typescript-eslint/*` and `import/first`, all mapping to oxlint native plugins [synthesis; confirm per rule with `npx @oxlint/migrate`]. It also sets globals (`__DEV__`, browser globals) and **3 Expo-specific rules**: `expo/use-dom-exports`, `expo/no-env-var-destructuring`, `expo/no-dynamic-env-var`. `eslint-plugin-expo` rules use only `context.report`, with no parser services or type info [pkg, read from `build/rules/*.js`]. That makes them candidates for oxlint's JS plugin host, which supports "almost the entirety of ESLint's plugin API" but not type-aware JS rules ([JS plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins.html)). **Unverified:** that `eslint-plugin-expo` actually runs under oxlint. It is not in the "known-supported" list, so test it.

If a needed rule is missing, the documented fallback is to run both, `oxlint && eslint`, with `eslint-plugin-oxlint` turning off overlapping ESLint rules ([migrate from ESLint](https://oxc.rs/docs/guide/usage/linter/migrate-from-eslint.html)).

### 3.4 Formatting: oxfmt

- Beta since 2026-02-24. It passes "100% of Prettier's JavaScript and TypeScript conformance tests" and is ">30x faster than Prettier". It has built-in import sorting, Tailwind class sorting and package.json sorting. Migrate with `oxfmt --migrate prettier`. The road to stable lists Prettier plugin support and stability ([Oxfmt Beta](https://oxc.rs/blog/2026-02-24-oxfmt-beta)) [source]. The current version 0.80.0 is pre-1.0 [pkg].
- Config: `.oxfmtrc.json`/`.jsonc`/`oxfmt.config.ts`, nearest-wins. **Default `printWidth: 100` (Prettier's is 80)** ([formatter config](https://oxc.rs/docs/guide/usage/formatter/config.html)) [source].
- Expo's guide documents Prettier via `eslint-plugin-prettier` ([Expo ESLint guide](https://docs.expo.dev/guides/using-eslint/)). Without ESLint, that integration doesn't apply; formatting becomes a separate `--check` task [synthesis].

---

## 4. Compilation and build

### 4.1 Expo app

- **Metro does the build, with no extra steps.** From SDK 52 "Expo configures Metro automatically for monorepos" when using `expo/metro-config`. Remove legacy `watchFolders` / `nodeModulesPath` / `extraNodeModules` / `disableHierarchicalLookup` overrides ([Expo monorepos](https://docs.expo.dev/guides/monorepos/)) [source].
- **Shared packages as source**: Metro follows package `exports`, adds the `react-native` condition on native and `browser` on web, and resolves symlinks outside the root ([Metro config](https://docs.expo.dev/versions/latest/config/metro/), [Metro resolution](https://metrobundler.dev/docs/resolution)) [source]. Metro also tries an explicit path like `./foo.ts` as-is before appending extensions ([Metro resolution, RESOLVE_FILE](https://metrobundler.dev/docs/resolution)) [source]. That matters because `packages/domain` will use `.ts` extensions for Node (§4.3).
- **Faster transforms** [source]: SDK 58 adds an experimental oxc-based "Noxcturnal" transformer (`experiments.noxcturnalTransformWorker`) that roughly doubles cold bundling. It only applies without custom Babel plugins or presets and skips Reanimated/Worklets files ([SDK 58](https://expo.dev/changelog/sdk-58)). Try it, but keep Babel as the fallback.
- **EAS Build** [source]: run `eas` from the app directory, keeping `eas.json` and credentials per app. Use a `postinstall` only if workspace packages need building ([EAS monorepos](https://docs.expo.dev/build-reference/build-with-monorepos/)). With just-in-time packages there is nothing to build [synthesis].
- **Web output gotcha** [source]: SDK 58 projects "default to `web.output: "server"` when unset". ADR 0001 requires `"single"`, so set it explicitly ([SDK 58](https://expo.dev/changelog/sdk-58)).
- **Metro cache**: transforms are "heavily cached"; use `--clear` after config changes ([Metro config](https://docs.expo.dev/versions/latest/config/metro/)) [source].

### 4.2 Fastify server

- **Node type stripping is Stable** ("Stability: 2 - Stable", stabilized in v25.2.0/v24.12.0, on by default since v22.18/v23.6). `--experimental-transform-types` was removed in v26.0.0 ([Node TypeScript docs, v26.13.1](https://nodejs.org/api/typescript.html)) [source]. Constraints from the same page:
  - Erasable syntax only: no `enum`, no runtime `namespace`, no parameter properties, no `import =`, no decorators.
  - `tsconfig` is ignored, so **`paths` aliases don't work**. Use `#`-prefixed subpath imports instead.
  - File extensions are mandatory in imports (`./file.ts`), and `import type` is required.
  - No `.tsx`, and no type checking.
  - **"Node.js refuses to handle TypeScript files inside folders under a `node_modules` path."**
  - Recommended tsconfig: `module: nodenext`, `rewriteRelativeImportExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `target: esnext`, and `noEmit` if you only execute.
- **Contradicting guidance:** Fastify's TypeScript reference (v5.12.8) still documents only `tsc` compile, then `node index.js`. It says nothing about type stripping, and it asks for `target` ≥ es2017 ([Fastify TS reference](https://fastify.dev/docs/latest/Reference/TypeScript/)). Both work. Node's docs are the authority on the runtime; Fastify's page is just older guidance [synthesis].
- **Workspace packages and the `node_modules` rule** [synthesis, partly sourced]: Node resolves symlinks to their real path by default ([Node CLI `--preserve-symlinks`](https://nodejs.org/api/cli.html#--preserve-symlinks)) [source]. A pnpm workspace link `apps/server/node_modules/@prayerteam/domain → packages/domain` should therefore load from `packages/domain/src/*.ts`, outside `node_modules`, and be stripped. **Verified 2026-11-27 (#37)** on Node 24.22.3 with pnpm 12.23.0's isolated linker: `node apps/server/src/main.ts` imports `@prayerteam/domain` through `apps/server/node_modules/@prayerteam/domain → ../../../../packages/domain` and strips it. With `--preserve-symlinks` the same import fails with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`, so never set that flag (or `NODE_PRESERVE_SYMLINKS`). The `turbo prune --docker` image is still unverified (#34).
  - **`pnpm deploy` breaks this.** It installs workspace deps into the target's own `node_modules` as `file:` deps ([pnpm deploy](https://pnpm.io/cli/deploy)) [source], so `domain`'s `.ts` would sit under `node_modules` and Node would refuse it [synthesis].
- **Recommended production packaging** [synthesis]:
  - Build the Docker image from `turbo prune @prayerteam/server --docker`, which keeps the workspace directory layout ([Turborepo Docker guide](https://turborepo.dev/docs/guides/tools/docker)) [source].
  - Then run `pnpm install --prod --frozen-lockfile` in the image and start with `node apps/server/src/main.ts`. No compile step and no `dist`.
  - The Turborepo Docker page's examples use yarn/npm and Node 18. **Unverified:** pruned-lockfile behaviour with pnpm 12 and how symlinks survive.
- **Fallback if that fails** [synthesis]: bundle the server and inline workspace packages with a bundler, and run plain JS. I didn't research a specific bundler's docs here; `tsdown` 0.23.7 exists on npm [pkg] but its docs were not reviewed.
- **Node version:** use Node 24 or 26 LTS. Expo SDK 58 tooling requires 22.13+ / 24.3+ / 26+ and not odd releases ([SDK 58](https://expo.dev/changelog/sdk-58)). TS config files for oxlint need ≥22.18 or ≥24 ([oxlint config](https://oxc.rs/docs/guide/usage/linter/config.html)). Node 24.12+ is where stripping is stable. **Pin Node 24 LTS (≥24.12) or 26 LTS in `.nvmrc`/`engines` and the Docker base image** [synthesis].

### 4.3 `packages/domain` (shared Zod schemas)

[synthesis] A just-in-time package (`exports` → `./src/index.ts`, no build), written to satisfy both consumers:

- `erasableSyntaxOnly` + `verbatimModuleSyntax`, so Node can strip it.
- Relative imports with `.ts` extensions, which Node requires and Metro resolves as-is.
- No `paths` aliases. Use `#` subpath `imports` if needed.

Its tsconfig uses `module: nodenext`. The app's tsconfig (bundler resolution) will also check these files when it imports them, so it needs `allowImportingTsExtensions`. That flag is legal only with `noEmit`/`emitDeclarationOnly` ([tsconfig ref](https://www.typescriptlang.org/tsconfig/#allowImportingTsExtensions)) [source], and Expo's base sets `noEmit` [pkg]. Turborepo describes this "Just-in-Time" style and notes `imports` must target source ([Turborepo TS guide](https://turborepo.dev/docs/guides/tools/typescript)) [source].

---

## 5. pnpm workspace layout and scripts

### 5.1 Facts [source]

- Workspaces are defined in `pnpm-workspace.yaml`. `workspace:*` refuses non-local resolution ([pnpm workspaces](https://pnpm.io/workspaces)).
- Catalogs (`catalog:` / named `catalogs`) keep versions in one place, and `catalogMode: strict` rejects off-catalog versions ([pnpm catalogs](https://pnpm.io/catalogs)).
- In pnpm 12, **all non-auth settings live in `pnpm-workspace.yaml`**. Only auth/registry/TLS/proxy settings are read from `.npmrc` ([pnpm settings](https://pnpm.io/settings)).
- `nodeLinker` defaults to `isolated`; `hoisted` gives a flat npm-style tree ([node-modules settings](https://pnpm.io/settings/node-modules)).
- **Dependency build scripts are blocked by default.** `strictDepBuilds: true` makes install fail on unreviewed ones, and each must be allowed in `allowBuilds` ([build settings](https://pnpm.io/settings/build)). Expect to allow a few (for example native or postinstall packages pulled in by Expo); the exact list is unknown until install.
- `minimumReleaseAge` defaults to 1440 minutes, non-strict ([dependency resolution](https://pnpm.io/settings/dependency-resolution)).
- Expo: isolated installs are supported "starting with SDK 54". Use `nodeLinker: hoisted` if they cause problems. Duplicate React / React Native / native modules break builds; check with `pnpm why --depth=10 react-native`. From SDK 55, `autolinkingModuleResolution` is automatic in monorepos ([Expo monorepos](https://docs.expo.dev/guides/monorepos/)).

### 5.2 Example `pnpm-workspace.yaml` [synthesis]

```yaml
packages:
  - apps/*
  - packages/*

# nodeLinker: isolated   # default; switch to `hoisted` only if Expo/RN tooling misbehaves
catalogMode: strict

catalog:
  typescript: ^7.0.2
  oxlint: ^1.95.0
  oxlint-tsgolint: ^7.0.2008
  oxfmt: ^0.80.0
  turbo: ^2.11.13
  zod: <pin when adding>
  "@types/node": <match Node major>

allowBuilds:
  # fill from the first `pnpm install` failure list (ERR_PNPM_IGNORED_BUILDS)
```

### 5.3 Layout [synthesis]

```
apps/
  mobile/          # Expo Router app (iOS, Android, web), eas.json lives here
  server/          # Fastify API, runs .ts directly on Node
packages/
  domain/          # Zod schemas + shared types, JIT (source) package
  api-client/      # generated openapi-typescript client (optional separate pkg)
  tsconfig/        # shared tsconfig JSON files
tsconfig.json      # editor-only root: "files": [] (oxlint type-aware wants this)
.oxlintrc.json     # root lint config (typeAware is root-only)
.oxfmtrc.json
turbo.json
```

### 5.4 tsconfigs [synthesis; options cited above]

`packages/tsconfig/base.json`:

```jsonc
{
  "compilerOptions": {
    // TS 7 defaults already give strict, module esnext, types [] — restated for clarity
    "strict": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "isolatedModules": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "noEmit": true,
    "incremental": true, // verify TS 7 + noEmit behaviour
    "tsBuildInfoFile": "${configDir}/node_modules/.cache/tsbuildinfo.json",
  },
}
```

`${configDir}` is used by Expo's own base [pkg].

`apps/mobile/tsconfig.json`:

```jsonc
{
  "extends": ["expo/tsconfig.base", "@prayerteam/tsconfig/base.json"],
  "compilerOptions": {
    "allowImportingTsExtensions": true, // needed to check packages/domain sources
    "paths": { "@/*": ["./src/*"] }, // no baseUrl (TS 7 error)
  },
  "include": ["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"],
}
```

**Check that `erasableSyntaxOnly` doesn't clash with any RN or Expo types the app imports.** It only affects our own source, but verify.

`apps/server/tsconfig.json` (matches Node's recommended settings, [Node TS docs](https://nodejs.org/api/typescript.html)):

```jsonc
{
  "extends": "@prayerteam/tsconfig/base.json",
  "compilerOptions": {
    "module": "nodenext",
    "target": "esnext",
    "rewriteRelativeImportExtensions": true,
    "types": ["node"],
  },
  "include": ["src/**/*.ts"],
}
```

`packages/domain/tsconfig.json`: same as the server's, but without `types: ["node"]`.

Root `tsconfig.json` (editor/oxlint only): `{ "files": [] }`.

### 5.5 Scripts and `turbo.json` [synthesis, patterned on the Turborepo TS and oxc guides]

Root `package.json`:

```jsonc
{
  "packageManager": "pnpm@12.23.0",
  "engines": { "node": ">=24.12" },
  "scripts": {
    "lint": "oxlint --type-aware .",
    "lint:fix": "oxlint --type-aware --fix .",
    "format": "oxfmt --check",
    "format:fix": "oxfmt .",
    "check-types": "turbo run check-types",
    "ci": "turbo run check-types //#lint //#format",
  },
}
```

Per package: `"check-types": "tsc --noEmit"`, and in `apps/mobile` also `"generate": "expo customize tsconfig.json"` for typed routes. `apps/server`: `"dev": "node --watch src/main.ts"`, `"start": "node src/main.ts"`, plus `"generate": "<emit openapi.json>"` (ADR 0002).

`turbo.json`:

```jsonc
{
  "tasks": {
    "topo": { "dependsOn": ["^topo"] },
    "generate": { "outputs": [".expo/types/**", "expo-env.d.ts", "openapi.json"] },
    "check-types": { "dependsOn": ["topo", "generate"], "outputs": ["node_modules/.cache/tsbuildinfo.json"] },
    "//#lint": {},
    "//#lint:fix": { "cache": false },
    "//#format": {},
    "//#format:fix": { "dependsOn": ["//#lint:fix"], "cache": false },
  },
}
```

The Turborepo oxc guide recommends root `//#lint` / `//#format` tasks, but warns that any config or version change misses the cache for the whole root task ([Turborepo oxc guide](https://turborepo.dev/docs/guides/tools/oxc)) [source]. At oxlint speeds that's fine.

### 5.6 `.oxlintrc.json` [synthesis; keys from oxlint config docs]

```jsonc
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["eslint", "typescript", "unicorn", "oxc", "react", "import", "jsx-a11y", "promise"],
  "jsPlugins": ["eslint-plugin-expo"], // alpha host; verify it loads
  "categories": { "correctness": "error", "suspicious": "warn" },
  "options": { "typeAware": true }, // root-only
  "rules": {
    "typescript/no-floating-promises": "error",
    "expo/no-dynamic-env-var": "error",
    "expo/no-env-var-destructuring": "error",
    "expo/use-dom-exports": "error",
  },
  "overrides": [
    { "files": ["apps/server/**", "packages/domain/**"], "plugins": ["node"], "env": { "node": true } },
    { "files": ["apps/mobile/**"], "globals": { "__DEV__": "readonly" } },
  ],
  "ignorePatterns": ["**/.expo/**", "**/dist/**", "apps/mobile/android/**", "apps/mobile/ios/**"],
}
```

Do **not** enable `options.typeCheck`; `tsc` owns type errors (§2.4). Generate a first draft with `npx @oxlint/migrate` against a scratch `eslint-config-expo` flat config, so the ported rules match Expo's set ([migrate](https://oxc.rs/docs/guide/usage/linter/migrate-from-eslint.html)).

---

## 6. CI and caching

[source] oxlint's CI guide covers the pnpm setup:

- Use `pnpm install --frozen-lockfile` and `actions/setup-node` with `cache: pnpm`.
- Pin actions to SHAs.
- GitHub annotations are automatic when oxlint detects Actions ([oxlint CI](https://oxc.rs/docs/guide/usage/linter/ci.html)).

Turborepo documents `actions/cache` on `.turbo` (`key: ${{ runner.os }}-turbo-${{ github.sha }}`, `restore-keys: ${{ runner.os }}-turbo-`) as the no-Vercel option. Its example pins old action and pnpm versions, so update them ([Turborepo GH Actions](https://turborepo.dev/docs/guides/ci-vendors/github-actions)).

[synthesis] Minimal-compute pipeline, one job:

1. checkout → pnpm/action-setup (version from `packageManager`) → setup-node (LTS, `cache: pnpm`) → `pnpm install --frozen-lockfile`.
2. Restore `.turbo` cache.
3. `pnpm ci`: lint and format run in parallel with `check-types`, which runs `generate` first.
4. `git diff --exit-code apps/server/openapi.json` (ADR 0002's committed-contract check).
5. EAS builds are triggered separately and only on release, not on every PR.

On a small runner, `tsc`'s default `--checkers 4` is fine, and `--singleThreaded` is there if memory is tight (TS 7.0 post). Pre-commit: oxlint's docs show lint-staged and a `pre-commit` mirror ([oxlint CI](https://oxc.rs/docs/guide/usage/linter/ci.html)).

---

## 7. Editor integration

- **VS Code, oxlint and oxfmt:** the single extension `oxc.oxc-vscode`.
  - Fix on save: `"editor.codeActionsOnSave": { "source.fixAll.oxc": "always" }`. Type-aware in the editor follows the root `options.typeAware` or `oxc.typeAware` ([linter editors](https://oxc.rs/docs/guide/usage/linter/editors.html)).
  - Formatting: `"editor.defaultFormatter": "oxc.oxc-vscode"` + `formatOnSave`. The extension runs the project-local `oxfmt --lsp` ([formatter editors](https://oxc.rs/docs/guide/usage/formatter/editors.html)) [source].
  - Zed, JetBrains and Neovim plugins exist (same pages).
- **TypeScript 7 language server:** the `TypeScriptTeam.native-preview` VS Code extension becomes the default once installed. It now has auto-imports, inlay hints, go-to-source-definition, sort/remove unused imports and more (TS 7.0 post). Built-in VS Code status is unverified (§2.3).
- Commit `.vscode/extensions.json` (`oxc.oxc-vscode`, `TypeScriptTeam.native-preview`, `expo.vscode-expo-tools`?) and `.vscode/settings.json` [synthesis]. I didn't verify the Expo Tools extension ID.
- Uninstall or disable the ESLint and Prettier extensions for this workspace to avoid duplicate diagnostics [synthesis].

---

## 8. Compatibility caveats and gotchas

1. **We diverge from Expo's documented lint path.** Expo documents only ESLint + `eslint-config-expo` + Prettier ([guide](https://docs.expo.dev/guides/using-eslint/)), so `npx expo lint` will try to set up ESLint. Don't run it. The Expo rules depend on oxlint's **alpha** JS plugin host.
2. **No built-in react-native lint plugin** in oxlint ([plugins](https://oxc.rs/docs/guide/usage/linter/plugins.html)). Community `eslint-plugin-react-native` via `jsPlugins` is untested.
3. **TS 7 removes `baseUrl`** and other legacy options. Expo's own docs still show `baseUrl` (§2.2), and so may third-party templates or tsconfigs in packages we extend. oxlint type-aware rejects them too.
4. **TS 7 ships no JS API, and 7.1's new API is beta.** Any tool that `require('typescript')` needs `@typescript/typescript6`. Audit codegen tools (`openapi-typescript`) when they are added. **Checked 2026-11-27 (#41):** `typescript@7.0.2`'s package entry is only `lib/version.cjs`, so `openapi-typescript` 7.13 (peer `typescript ^5.x`, which builds its output with the compiler API) can't run on it. `packages/api-client` aliases `typescript` to `@typescript/typescript6@6.0.2` through a named pnpm catalog (`catalog:ts6`), allows version 6 for that one peer, and type-checks itself with `tsc6`. Generation works and nothing else in the repo sees TS 6.
5. **The TS 7 editor experience** relies on an extension. The language service is listed as "in progress" in the archived typescript-go README.
6. **Type-aware lint rule counts differ:** 59/61 in the blog, 60/62 in the docs. Large programs can use a lot of memory ([type-aware](https://oxc.rs/docs/guide/usage/linter/type-aware.html)). tsrs is beta.
7. **oxfmt is beta/pre-1.0.** Its default width of 100 differs from Prettier's 80, and it has no Prettier plugin support yet.
8. **pnpm isolated installs + Expo:** officially supported from SDK 54. The escape hatch is `nodeLinker: hoisted`. Watch for duplicate `react`/`react-native` copies and use `pnpm why`.
9. **pnpm 12 blocks dependency build scripts by default** (`strictDepBuilds: true`), so the first install of Expo deps will likely fail until `allowBuilds` is filled in.
10. **Node type stripping:**
    - It refuses `.ts` under `node_modules`, which rules out `pnpm deploy`-style packaging unless we bundle.
    - It ignores `paths`, needs `.ts` extensions, and forbids enums, parameter properties and decorators.
    - Fastify plugins using decorators-as-syntax are not a concern (Fastify "decorators" are an API, not TS syntax) [synthesis].
11. **Expo SDK 58 changes the web default to `web.output: "server"`.** Set `"single"` explicitly per ADR 0001.
12. **The Noxcturnal transformer is experimental** and is skipped when custom Babel plugins (for example Reanimated) are present.

## 9. Open questions / to verify

- [ ] Does `tsc` 7 with `incremental` + `noEmit` write and reuse `.tsbuildinfo`? If not, drop `incremental` and rely on Turborepo caching. **Deferred (#24):** every package is on TS ~6.0.3 (#29), no tsconfig sets `incremental`, and `turbo typecheck` caching is the only reuse. Revisit when Expo supports TS 7.
- [x] Does `eslint-plugin-expo` load and report correctly under oxlint `jsPlugins` (alpha)? **Moot (#24):** #18 rejected oxlint. `eslint-plugin-expo` runs under ESLint 9 through `eslint-config-expo` (§10).
- [x] Run `@oxlint/migrate` on a stock `eslint-config-expo` flat config and list any rules it can't map. **Moot, as above.**
- [ ] Is TS 7 now the built-in TypeScript in the current VS Code release?
- [ ] Is there any official Expo statement on TypeScript 7 support? Run `npx expo-doctor` once the app exists. **`expo-doctor` run (#24, 2026-11-30):** `expo-doctor` 1.21.9 passed 19 of 20 checks and raised nothing about TypeScript 6.0.3. The one failure is the SDK patch drift §10 already notes (`expo` 58.0.26 vs `~58.1.0`, `expo-router` 58.0.32 vs `~58.0.33`). Still open: an official Expo statement on TS 7.
- [ ] Does Node strip types for workspace packages reached via pnpm symlinks (realpath outside `node_modules`)? **Dev: yes (§4.2, #37).** Still to check in a `turbo prune --docker` + pnpm 12 image (#34).
- [x] Does `openapi-typescript` (and any other codegen) need the TS JS API? **Yes; TS 6 is scoped to `packages/api-client` (§8.4, #41).**
- [x] Which packages need `allowBuilds` entries on first install? **None so far (§10).**
- [x] Does `erasableSyntaxOnly`/`allowImportingTsExtensions` in the app tsconfig cause friction with Expo templates or generated route types? **No (§10).**
- [ ] When TS 7.1 goes stable (expected around December 2026 per the 7.1 Beta post), re-evaluate `tsc -b` and the tsrs backend.
- [ ] Turborepo's Docker and GitHub Actions examples use old Node, pnpm and action versions; confirm the current equivalents.

## 10. Findings under #18's toolchain (#29, 2026-11-29)

Found while setting up ESLint 9, Prettier and `tsc` 6 [run].

- **`allowBuilds`:** none needed. Installing TypeScript 6.0.3, ESLint 9.39.5, `eslint-config-expo` 58.0.4, typescript-eslint 8.72.2, Prettier 3.10.1, Husky and lint-staged reported no blocked build scripts, so `allowBuilds` stays `{}`.
- **`allowImportingTsExtensions` and erasable-only syntax with typed routes:** no friction. The app's tsconfig sets `allowImportingTsExtensions` (for `domain`'s `.ts` imports) over `expo/tsconfig.base`. `erasableSyntaxOnly` lives only in `tsconfig.node.json` (domain, db, server, api-client, infra), not the app's. The generated `.expo/types/router.d.ts` type-checks under both, and a link to a missing route fails `tsc` as expected.
- **Generating route types without Metro:** `expo customize tsconfig.json` runs Expo's type generation and exits. It is the app's `generate` script. Three side effects:
  - When `experiments.typedRoutes` is off, it rewrites `tsconfig.json` without the typed-routes `include` entries and drops its comments.
  - When it is on, it adds `.expo/types/**/*.ts` and `expo-env.d.ts` to `include` only if they're missing. They're committed, so it leaves the file alone.
  - It writes `apps/mobile/.gitignore` with `expo-env.d.ts`, which is committed. Prettier reads only the root `.gitignore`, so `.prettierignore` lists the file too.
- **`eslint-config-expo` beside typescript-eslint:** Expo depends on its own copy of `@typescript-eslint/eslint-plugin`, and ESLint refuses two copies ("Cannot redefine plugin"). `expoApp()` in `packages/config/eslint.js` swaps typescript-eslint's plugin and parser into Expo's blocks. It also scopes every block to `apps/mobile/**`, apart from the Node-only Playwright harness.
- **Expo's config uses `warn`,** and sets `eqeqeq` to `"smart"`. `noWarnings()` promotes every `warn` to `error`. The shared rules come after Expo's layer and restate options (`["error", "always"]`), because a later severity-only entry keeps the earlier options.
- **`expo install --check`** no longer flags `typescript` once the exclusion is gone. On 2026-11-29 it still reports `expo` 58.1.0 and `expo-router` 58.0.33 (released 2026-11-26), which is an SDK patch bump outside #29.
- **NativeWind is not installed yet,** so `.prettierrc` has no `prettier-plugin-tailwindcss`. Add it when NativeWind arrives, set to sort classes inside `cn` too (`tailwindFunctions: ["cn"]`). `.prettierrc` is JSON and can't hold this note.
