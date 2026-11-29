import type { Database } from "@prayerteam/db";
import { authSchema } from "@prayerteam/db";
import { minPasswordLength } from "@prayerteam/domain";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { appOrigin, type AuthConfig } from "./config.ts";
import { rateLimits } from "./rate-limits.ts";
import { passwordResetEmail, resetPasswordLink } from "./reset-email.ts";

// In seconds, as Better Auth counts.
const minute = 60;
const day = 24 * 60 * minute;

// Every path that takes an email treats " Ann@Example.org " as
// "ann@example.org" (#32).
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Better Auth (ADR 0003), configured as #32 decides. Its `user` is our
// Account (GLOSSARY.md), stored in the `account` table; its own `account`
// table, a sign-in method, is renamed `credential` to avoid the clash.
//
// `runInBackground` takes work Better Auth needn't wait for, such as sending
// the reset email; Better Auth catches and logs its errors.
export function createAuth(db: Database, config: AuthConfig, runInBackground?: (work: Promise<unknown>) => void) {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    secret: config.secret,
    baseURL: config.baseUrl,
    basePath: "/api/auth",
    trustedOrigins: [...config.trustedOrigins, appOrigin],
    // Native apps keep the session in secure storage and send it as a
    // cookie header; the plugin takes their expo-origin as the Origin.
    plugins: [expo()],
    user: { modelName: "account" },
    account: { modelName: "credential" },
    emailAndPassword: {
      enabled: true,
      // No open sign-up: Accounts are created by Accounts.create()
      // (accounts.ts), which the joining flows and the seed call.
      disableSignUp: true,
      minPasswordLength,
      revokeSessionsOnPasswordReset: true,
      // Better Auth's default lifetime, an hour; the link works once.
      // The reset email says "within the next hour"; change both together.
      resetPasswordTokenExpiresIn: 60 * minute,
      // Not sent for an unknown email, which gets the same answer. Sent in
      // the background (runInBackground), so a known email isn't answered
      // later, or differently when sending fails.
      sendResetPassword: async ({ user, token }) => {
        await config.email.send(passwordResetEmail(user.email, resetPasswordLink(config.baseUrl, token)));
      },
    },
    session: {
      // 90 days of use: each use more than a day after the last refresh
      // pushes the expiry forward again.
      expiresIn: 90 * day,
      updateAge: day,
      // Off, so a revoked session fails on its very next request.
      cookieCache: { enabled: false },
    },
    advanced: {
      ...(runInBackground && { backgroundTasks: { handler: runInBackground } }),
      // Explicit, because Better Auth turns both checks off when NODE_ENV is
      // "test", and the tests must see what production does.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Postgres 18 generates UUIDv7 primary keys (packages/db conventions).
      database: { generateId: false },
      // Only /api reads the session; nothing else on the domain gets it.
      defaultCookieAttributes: { path: "/api" },
    },
    rateLimit: rateLimits(config.rateLimit),
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as { email?: unknown } | undefined;
        // A password change always signs out every other device, whatever
        // the client asks (#32). This device gets a new session cookie.
        if (ctx.path === "/change-password" && body) {
          return { context: { body: { ...body, revokeOtherSessions: true } } };
        }
        if (typeof body?.email === "string") {
          return { context: { body: { ...body, email: normaliseEmail(body.email) } } };
        }
        return undefined;
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
