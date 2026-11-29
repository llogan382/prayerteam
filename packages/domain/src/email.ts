// Every path that takes an email treats " Ann@Example.org " as
// "ann@example.org" (#32): sign-in, Create Account, reset, Email Invites.
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
