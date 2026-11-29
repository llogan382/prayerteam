import type { BetterAuthOptions } from "better-auth";

// In seconds, as Better Auth counts.
const minute = 60;

// Per client address (http.ts passes Fastify's request.ip) and endpoint,
// counted in Postgres so limits hold across restarts and both servers of a
// blue/green deploy (ADR 0005). Each rule allows `max` requests in `window`
// seconds; other endpoints get 100 in 10 seconds.
export function rateLimits(enabled: boolean): BetterAuthOptions["rateLimit"] {
  return {
    enabled,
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
  };
}
