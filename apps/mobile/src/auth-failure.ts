import { minPasswordLength, productName } from "@prayerteam/domain";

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
    return error
      ? ({ status: error.status, ...(error.code && { code: error.code }) } satisfies AuthFailure)
      : undefined;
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
