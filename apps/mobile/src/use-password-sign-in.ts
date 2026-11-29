import { useState } from "react";
import { type AuthFailure, attempt } from "./auth-failure";
import { authClient } from "./auth";

// Signing in with an email and password (#32): the attempt, whether it is
// in flight, and how the last one failed. On success the session changes
// and whatever watches it moves on.
export function usePasswordSignIn() {
  const [failure, setFailure] = useState<AuthFailure>();
  const [busy, setBusy] = useState(false);

  async function signIn(email: string, password: string) {
    setBusy(true);
    setFailure(await attempt(() => authClient.signIn.email({ email, password })));
    setBusy(false);
  }

  return { failure, busy, signIn };
}
