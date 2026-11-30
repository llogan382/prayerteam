// Better Auth on Fastify: its endpoints, and the session check on every
// other route (ADR 0003, ADR 0004).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ProblemError } from "../problems.ts";
import type { Auth } from "./auth.ts";
import { toAccount } from "./create-account.ts";

// The request's headers for Better Auth, with X-Forwarded-For replaced by
// the one client address Fastify resolved (request.ip), which Better Auth
// rate-limits by and records on the session. Whatever a client puts in the
// header itself is ignored, except for the hops AppConfig.trustProxy trusts.
function headersOf(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  headers.set("x-forwarded-for", request.ip);
  return headers;
}

// Every Set-Cookie Better Auth answered with, as separate headers.
function forwardCookies(reply: FastifyReply, headers: Headers): void {
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) reply.header("set-cookie", cookies);
}

// Better Auth's own endpoints under /api/auth/*, inside the Fastify app so
// the app-version check and logging apply to them. They are Better Auth's
// shapes, not ours, so they stay out of openapi.json (ADR 0003).
export function mountAuthEndpoints(api: FastifyInstance, auth: Auth, baseUrl: string): void {
  api.route({
    method: ["GET", "POST"],
    url: "/auth/*",
    config: { public: true },
    schema: { hide: true },
    async handler(request, reply) {
      const response = await auth.handler(
        new Request(new URL(request.url, baseUrl), {
          method: request.method,
          headers: headersOf(request),
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
        }),
      );
      reply.status(response.status);
      response.headers.forEach((value, name) => {
        if (name !== "set-cookie") reply.header(name, value);
      });
      forwardCookies(reply, response.headers);
      return reply.send(response.body ? Buffer.from(await response.arrayBuffer()) : null);
    },
  });
}

// Authenticates every non-public route, and only authenticates (ADR 0004):
// no valid session is 401 unauthenticated. It runs on onRequest, before
// validation, so a signed-out request learns nothing from a 400.
export function requireSession(auth: Auth) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.routeOptions.config.public) return;
    const { response: session, headers } = await auth.api.getSession({
      headers: headersOf(request),
      returnHeaders: true,
    });
    if (!session) throw new ProblemError("unauthenticated", "Sign in to continue.");
    // A session more than a day old was just extended; send the refreshed
    // cookie so the browser's copy is extended too.
    forwardCookies(reply, headers);
    request.account = toAccount(session.user);
    request.sessionId = session.session.id;
  };
}

// Signs in through Better Auth's server API and puts its session cookie on
// the reply, so a just-created Account is signed in like any other.
export async function signInOnReply(
  auth: Auth,
  request: FastifyRequest,
  reply: FastifyReply,
  body: { email: string; password: string },
): Promise<void> {
  const { headers } = await auth.api.signInEmail({ body, headers: headersOf(request), returnHeaders: true });
  forwardCookies(reply, headers);
}
