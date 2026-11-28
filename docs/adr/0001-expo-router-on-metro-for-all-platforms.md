# Expo Router on Metro for web, iOS, and Android

One Expo app (Expo Router + React Native Web, bundled by Metro) serves iOS, Android, and the website, in a pnpm + Turborepo monorepo alongside the API. We chose this over Vite/TanStack Router for web and over Solito + Next.js because Expo Router only runs on Metro and TanStack Router doesn't run on native, so either alternative means a second web app with its own route tree and build pipeline, which is a lot to maintain for a solo developer.

## Considered Options

- **Separate Vite + TanStack Router web app sharing RN components via React Native Web**: rejected; two route trees, hand-rolled RNW bundler config, drift between apps.
- **Solito + Next.js for web, Expo for native**: rejected; gives server rendering we don't need, and Expo calls it outside its official workflow.
- **Bare React Native + separate React web app**: rejected; shares only logic, not UI.

## Consequences

- The web build is a single-page app (`web.output: "single"`), so the host must rewrite every path to `index.html`, and shared links get one generic preview. Moving to `static` later is a config change, not a rewrite.
- Shared UI code can't use DOM elements or web-only libraries; web-specific code goes in `.web.tsx` files, and pull-to-refresh, `Alert`, and text long-press need web fallbacks.
- Native `ios/`/`android/` folders are generated (Continuous Native Generation), never committed; native changes go through config plugins.
