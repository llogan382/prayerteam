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
  fetch: expoFetch as unknown as typeof globalThis.fetch,
  app: { version: appVersion(), platform: appPlatform },
  onUpgradeRequired: markUpgradeRequired,
  onUnauthenticated: () => void endExpiredSession(),
  ...(sessionHeaders && { sessionHeaders }),
});
