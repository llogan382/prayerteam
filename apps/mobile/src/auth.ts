import { expoClient } from "@better-auth/expo/client";
import { appPlatformHeader, appVersionHeader, minPasswordLength, productName } from "@prayerteam/domain";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { apiBaseUrl } from "./api-url";
import { createFlag } from "./flag";
import { queryClient } from "./query-client";
import { markUpgradeRequired } from "./upgrade";
import { appPlatform, appVersion } from "./version";

const web = Platform.OS === "web";

// Better Auth's client for its own endpoints under /api/auth (ADR 0003). On
// the web it is same-origin and the browser keeps the httpOnly session
// cookie. Native apps keep the session in secure storage through the Expo
// plugin, which sends it as a cookie header with the app's scheme as the
// origin; on the web the plugin does nothing.
export const authClient = createAuthClient({
  baseURL: web ? window.location.origin : apiBaseUrl(),
  basePath: "/api/auth",
  plugins: [expoClient({ storagePrefix: "prayerteam", storage: SecureStore })],
  fetchOptions: {
    // The auth endpoints check the app version too (#32), so an outdated
    // app is told to update before it signs in.
    headers: { [appVersionHeader]: appVersion(), [appPlatformHeader]: appPlatform },
    onError: ({ response }) => {
      if (response.status === 426) markUpgradeRequired();
    },
  },
});

// What our own API needs to see the session (api.ts): on native, the cookie
// the Expo plugin stored. The web sends its cookie itself.
export const sessionHeaders = web
  ? undefined
  : async (): Promise<Record<string, string>> => {
      const cookie = await authClient.getCookie();
      return cookie ? { cookie } : {};
    };

// Shown on sign-in after this device was signed out without asking: the
// session expired, or was revoked by a password reset or change elsewhere,
// or by Member removal (#23).
const signedOutNotice = createFlag();
export const useSignedOutNotice = signedOutNotice.useValue;

// True while the Account holder's own sign-out is in flight, so it doesn't
// show the notice.
let signingOutOnPurpose = false;

async function signOutHere(): Promise<boolean> {
  const result = await authClient.signOut().catch(() => undefined);
  // Re-read the session even if the request failed: on native the Expo
  // plugin has already forgotten it.
  authClient.$store.notify("$sessionSignal");
  return !result?.error;
}

// Sign out on this device only; other devices stay signed in (#32).
export async function signOut(): Promise<boolean> {
  signingOutOnPurpose = true;
  const signedOut = await signOutHere();
  if (!signedOut) signingOutOnPurpose = false;
  return signedOut;
}

// Our API answered 401 unauthenticated (api.ts): forget the session here
// too. useSessionState then shows sign-in with the notice.
export async function endExpiredSession(): Promise<void> {
  await signOutHere();
}

export type SessionState = "loading" | "signed-in" | "signed-out";

// Whether this device is signed in, for the root layout's route guards. Use
// it once, there. Routing on it is UX only; the API enforces every rule.
//
// A failed session check (no network) keeps the last known state. Going
// from signed in to signed out without the Account holder asking shows the
// signed-out notice, and every sign-out clears the query cache.
export function useSessionState(): SessionState {
  const { data, isPending } = authClient.useSession();
  const previous = useRef<SessionState>("loading");
  // Only the first check is "loading". Better Auth is pending again on
  // every re-check while signed out, and showing the loading screen then
  // would unmount the screen being used.
  const state: SessionState = data ? "signed-in" : isPending && previous.current === "loading" ? "loading" : "signed-out";
  useEffect(() => {
    const was = previous.current;
    previous.current = state;
    if (state === "signed-in") {
      signedOutNotice.clear();
      // A sign-out that had nothing to end, as after a reset in a signed-out
      // browser, mustn't hide the next unasked-for one.
      if (was !== "signed-in") signingOutOnPurpose = false;
    }
    if (was === "signed-in" && state === "signed-out") {
      queryClient.clear();
      if (!signingOutOnPurpose) signedOutNotice.set();
      signingOutOnPurpose = false;
    }
  }, [state]);
  return state;
}

// A Better Auth call's failure, as the screens branch on it: its HTTP
// status (0 when nothing answered) and Better Auth's error code. Its
// errors are Better Auth's shape, not problem+json (ADR 0003).
export interface AuthFailure {
  status: number;
  code?: string;
}

// Runs a Better Auth call, resolving to its failure or undefined on success.
export async function attempt(call: () => Promise<{ error: { status: number; code?: string } | null }>) {
  try {
    const { error } = await call();
    return error ? ({ status: error.status, ...(error.code && { code: error.code }) } satisfies AuthFailure) : undefined;
  } catch {
    return { status: 0 } satisfies AuthFailure;
  }
}

// The message for a failure every auth screen can get.
export function commonFailureMessage(failure: AuthFailure): string {
  if (failure.status === 429) return "Too many attempts. Wait a few minutes, then try again.";
  return `Couldn't reach ${productName}. Check your connection and try again.`;
}

// Checked here before sending, with the same rule the API applies.
export function newPasswordProblem(password: string): string | undefined {
  if (password.length < minPasswordLength) return `Choose a password of at least ${minPasswordLength} characters.`;
  return undefined;
}
