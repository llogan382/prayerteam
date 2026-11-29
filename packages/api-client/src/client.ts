import { type AppPlatform, Problem } from "@prayerteam/domain";
import createFetchClient from "openapi-fetch";
import createQueryHooks from "openapi-react-query";
import { appVersionCheck, errorsAsProblems, session } from "./middleware.ts";
import type { paths } from "./schema.ts";

export interface ApiClientOptions {
  // Prefix for every path, which already starts with /api. "" means
  // same-origin, as on the web behind CloudFront (ADR 0005).
  baseUrl: string;
  // The fetch to use; the app passes expo/fetch.
  fetch: typeof globalThis.fetch;
  // Sent on every request, so the API can tell an outdated native app to
  // update (ADR 0002).
  app: { version: string; platform: AppPlatform };
  // Called on any 426 upgrade_required.
  onUpgradeRequired: () => void;
  // Called on any 401 unauthenticated: the session has expired or was
  // revoked, so the app signs out locally (#32).
  onUnauthenticated: () => void;
  // Headers that carry the session, read before every request. Native apps
  // pass the stored session cookie (Better Auth's Expo plugin); the web
  // leaves it out, since the browser sends its own cookie.
  sessionHeaders?: () => Promise<Record<string, string>>;
}

// The typed client and its TanStack Query hooks. A call with a wrong path,
// parameter or body fails the type check, because the types are generated
// from the server's committed openapi.json.
export function createApiClient(options: ApiClientOptions) {
  const client = createFetchClient<paths>({ baseUrl: options.baseUrl, fetch: options.fetch });
  client.use(appVersionCheck(options), session(options), errorsAsProblems);
  return { client, query: createQueryHooks(client) };
}

export type ApiClient = ReturnType<typeof createApiClient>;

// TanStack Query's `retry`: a 4xx problem won't change on retry; anything
// else (5xx, or no response) gets two more tries.
export function retryUnlessClientError(failures: number, error: unknown): boolean {
  const problem = Problem.safeParse(error);
  const clientError = problem.success && problem.data.status < 500;
  return !clientError && failures < 2;
}
