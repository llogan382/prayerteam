import { createApiClient } from "@prayerteam/api-client";
import { fetch as expoFetch } from "expo/fetch";
import { apiBaseUrl } from "./api-url";
import { sessionHeaders } from "./auth";
import { endExpiredSession } from "./session";
import { markUpgradeRequired } from "./upgrade";
import { appPlatform, appVersion } from "./version";

// Our own endpoints (ADR 0002). Better Auth's are called through authClient
// (auth.ts) instead (ADR 0003).
export const api = createApiClient({
  baseUrl: apiBaseUrl(),
  // expo/fetch takes the Request objects openapi-fetch passes; its own
  // types just don't name the DOM ones.
  fetch: expoFetch,
  app: { version: appVersion(), platform: appPlatform },
  onUpgradeRequired: markUpgradeRequired,
  onUnauthenticated: () => void endExpiredSession(),
  ...(sessionHeaders && { sessionHeaders }),
});

// A hand-written query function's failure: throw the API's Problem body as
// it is, as openapi-react-query's own hooks do, so every query's `error` is a
// Problem the screens can read the code of.
export function throwProblem(problem: unknown): never {
  throw problem;
}
