import { type EmailSender, noEmailSender } from "../email.ts";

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
  // it off; test/rate-limits.ts turns it on.
  rateLimit: boolean;
}

// What the native app sends as its origin: its URL scheme (app.json), set
// by Better Auth's Expo client as the expo-origin header.
export const appOrigin = "prayerteam://";

// For tools that build an Auth without serving requests: the schema
// generator, the OpenAPI generator and the seed. Nothing is signed with it.
export const offlineAuthConfig: AuthConfig = {
  secret: "offline-only-not-used-to-sign-anything",
  baseUrl: "http://localhost",
  trustedOrigins: [],
  email: noEmailSender,
  rateLimit: false,
};
