import { useEffect, useRef } from "react";
import { authClient } from "./auth";
import { createFlag } from "./flag";
import { queryClient } from "./query-client";

// This device's session over time: signing out, the notice after an
// unasked-for sign-out, and the state the root layout routes on.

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

function sessionChanged(was: SessionState, state: SessionState) {
  if (state === "signed-in") {
    signedOutNotice.clear();
    // A sign-out that had nothing to end, as after a reset in a signed-out
    // browser, mustn't hide the next unasked-for one.
    if (was !== "signed-in") signingOutOnPurpose = false;
  } else if (was === "signed-in" && state === "signed-out") {
    queryClient.clear();
    if (!signingOutOnPurpose) signedOutNotice.set();
    signingOutOnPurpose = false;
  }
}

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
    sessionChanged(previous.current, state);
    previous.current = state;
  }, [state]);
  return state;
}
