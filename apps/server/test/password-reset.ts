import type { App } from "../src/app.ts";
import { origin, sentEmails } from "./app.ts";

// Better Auth's password reset endpoints, as the web app calls them.

export function requestReset(app: App, email: string) {
  return app.inject({
    method: "POST",
    url: "/api/auth/request-password-reset",
    headers: { origin },
    payload: { email },
  });
}

// Asks for a reset and reads the token from the link in the latest email,
// as the reset page does from its URL.
export async function emailedToken(app: App, email: string): Promise<string> {
  await requestReset(app, email);
  const link = sentEmails(app)
    .at(-1)!
    .text.match(/https?:\/\/\S+/)![0];
  return new URL(link).searchParams.get("token")!;
}

export function resetPassword(app: App, token: string, newPassword: string) {
  return app.inject({
    method: "POST",
    url: "/api/auth/reset-password",
    headers: { origin },
    payload: { token, newPassword },
  });
}
