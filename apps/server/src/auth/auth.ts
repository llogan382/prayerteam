import type { Database } from "@prayerteam/db";
import { authSchema } from "@prayerteam/db";
import { minPasswordLength } from "@prayerteam/domain";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { type Email, type EmailSender, noEmailSender } from "../email.ts";

export interface AuthConfig {
  // Signs and encrypts session cookies and tokens. An SSM SecureString in
  // production (#34).
  secret: string;
  // The origin the app reaches the API on: the web app's own domain behind
  // CloudFront, so the cookie stays same-origin (ADR 0003, ADR 0005).
  baseUrl: string;
  // Origins allowed to make cookie-authenticated requests: the web
  // origin(s). The app's own scheme is always added (appOrigin).
  trustedOrigins: string[];
  // Sends the password reset email.
  email: EmailSender;
  // On in production. Tests that sign in many times from one address turn
  // it off; test/rate-limits.test.ts turns it on.
  rateLimit: boolean;
}

// What the native app sends as its origin: its URL scheme (app.json), set
// by Better Auth's Expo client as the expo-origin header.
export const appOrigin = "prayerteam://";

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
    // Per client address (accounts.ts passes Fastify's request.ip) and
    // endpoint, counted in Postgres so limits hold across restarts and both
    // servers of a blue/green deploy (ADR 0005). Each rule allows `max`
    // requests in `window` seconds; other endpoints get 100 in 10 seconds.
    rateLimit: {
      enabled: config.rateLimit,
      storage: "database",
      window: 10,
      max: 100,
      customRules: {
        // Slows password guessing to 10 tries in 15 minutes per address.
        "/sign-in/email": { window: 15 * minute, max: 10 },
        // Keeps anyone from flooding an inbox with reset emails.
        "/request-password-reset": { window: 15 * minute, max: 3 },
        // Slows guessing reset tokens.
        "/reset-password": { window: 15 * minute, max: 10 },
      },
    },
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

// The web app's reset page (apps/mobile), carrying Better Auth's token. The
// link always opens on the web, whichever device the email is read on.
function resetPasswordLink(baseUrl: string, token: string): string {
  const link = new URL("/reset-password", baseUrl);
  link.searchParams.set("token", token);
  return link.href;
}

// Plain wording with one link, and nothing about the Church or its Prayer
// Requests (#32).
function passwordResetEmail(to: string, link: string): Email {
  const lines = [
    "Someone asked to reset the password for your Prayer Team Account.",
    "To choose a new password, open this link within the next hour. It works once:",
  ];
  const ignore = "If you didn't ask for this, you can ignore this email. Your password won't change.";
  return {
    to,
    subject: "Reset your Prayer Team password",
    text: [...lines, link, ignore].join("\n\n"),
    html: [...lines.map((line) => `<p>${line}</p>`), `<p><a href="${link}">${link}</a></p>`, `<p>${ignore}</p>`].join("\n"),
  };
}

// For tools that build an Auth without serving requests: the schema
// generator, the OpenAPI generator and the seed. Nothing is signed with it.
export const offlineAuthConfig: AuthConfig = {
  secret: "offline-only-not-used-to-sign-anything",
  baseUrl: "http://localhost",
  trustedOrigins: [],
  email: noEmailSender,
  rateLimit: false,
};
