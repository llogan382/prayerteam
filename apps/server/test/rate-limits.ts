import { expect } from "vitest";
import type { App } from "../src/app.ts";
import { origin, testApp, testAuthConfig } from "./app.ts";

// Rate limiting is off in the other test files, which sign in many times
// from one address; here it is on, as in production.
export const rateLimitedApp = () => testApp({ auth: { ...testAuthConfig(origin), rateLimit: true } });

// Each test is its own client address, so their limits never meet.
export const clientAddress = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

export function signInFrom(
  app: App,
  remoteAddress: string,
  email: string,
  password: string,
  headers: Record<string, string> = {},
) {
  return app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    remoteAddress,
    headers: { origin, ...headers },
    payload: { email, password },
  });
}

// Sends until refused with 429, at most 100 times; returns the attempt that
// was refused. Every earlier answer must be `expected`.
export async function untilRefused(
  send: (attempt: number) => Promise<{ statusCode: number }>,
  expected: number,
): Promise<number> {
  for (let attempt = 1; attempt <= 100; attempt++) {
    const { statusCode } = await send(attempt);
    if (statusCode === 429) return attempt;
    expect(statusCode, `attempt ${attempt}`).toBe(expected);
  }
  throw new Error("Never rate limited");
}

export const exhaustSignIn = (app: App, address: string, email: string) =>
  untilRefused(() => signInFrom(app, address, email, "not the password"), 401);
