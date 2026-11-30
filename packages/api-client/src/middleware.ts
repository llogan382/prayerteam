// The client's middleware (ADR 0002): app version headers, the session,
// and every failure turned into a Problem.
import {
  type AppPlatform,
  appPlatformHeader,
  appVersionHeader,
  isProblemStatus,
  Problem,
  problem,
  problemContentType,
} from "@prayerteam/domain";
import type { Middleware } from "openapi-fetch";

// The response's Problem, or undefined if its body isn't one.
async function problemIn(response: Response): Promise<Problem | undefined> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  const problem = Problem.safeParse(body);
  return problem.success ? problem.data : undefined;
}

// The one place the version and platform headers are set, and where a
// 426 upgrade_required is noticed, whichever call got it.
export function appVersionCheck({
  app,
  onUpgradeRequired,
}: {
  app: { version: string; platform: AppPlatform };
  onUpgradeRequired: () => void;
}): Middleware {
  return {
    onRequest({ request }) {
      request.headers.set(appVersionHeader, app.version);
      request.headers.set(appPlatformHeader, app.platform);
      return request;
    },
    async onResponse({ response }) {
      if ((await problemIn(response))?.code === "upgrade_required") {
        onUpgradeRequired();
      }
      return undefined;
    },
  };
}

// The one place the session is attached and a 401 unauthenticated is
// noticed, whichever call got it.
export function session({
  sessionHeaders,
  onUnauthenticated,
}: {
  sessionHeaders?: (() => Promise<Record<string, string>>) | undefined;
  onUnauthenticated: () => void;
}): Middleware {
  return {
    async onRequest({ request }) {
      for (const [name, value] of Object.entries((await sessionHeaders?.()) ?? {})) request.headers.set(name, value);
      return request;
    },
    async onResponse({ response }) {
      if ((await problemIn(response))?.code === "unauthenticated") onUnauthenticated();
      return undefined;
    },
  };
}

// Puts a Problem in a Response: the client's adapter for problem+json.
function problemResponse(body: Problem): Response {
  return new Response(JSON.stringify(body), {
    status: body.status,
    headers: { "content-type": problemContentType },
  });
}

// Every failure reaches callers as a Problem (ADR 0002), so screens branch
// on `code`:
// - an error response whose body isn't a problem, such as a proxy's HTML
//   page, becomes one: not_found for a 404, internal_error with the same
//   status for a 5xx the catalogue lists, internal_error 502 for anything
//   else
// - a request that gets no response at all becomes a 503 internal_error
export const errorsAsProblems: Middleware = {
  async onResponse({ response }) {
    if (response.ok || (await problemIn(response))) return undefined;
    const { status } = response;
    const detail = `The API answered with HTTP ${status}.`;
    if (status === 404) return problemResponse(problem("not_found", { detail }));
    return problemResponse(
      problem("internal_error", {
        detail,
        ...(isProblemStatus("internal_error", status) ? { status } : { status: 502 }),
      }),
    );
  },
  onError() {
    return problemResponse(problem("internal_error", { status: 503, detail: "The API could not be reached." }));
  },
};
