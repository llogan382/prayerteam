// Create Account (#32), with Better Auth's own password rules and hasher
// (ADR 0003).
import { authSchema, type Database, type Transaction } from "@prayerteam/db";
import { type Account, normaliseEmail } from "@prayerteam/domain";
import { eq } from "drizzle-orm";
import type { Auth } from "./auth.ts";

export class AccountEmailTakenError extends Error {
  override name = "AccountEmailTakenError";

  constructor() {
    super("An Account already exists with that email");
  }
}

class InvalidPasswordLengthError extends Error {
  override name = "InvalidPasswordLengthError";

  constructor(min: number, max: number) {
    super(`Passwords need ${min} to ${max} characters`);
  }
}

// An Account as our code and API shapes see it (GLOSSARY.md). Better Auth
// calls it a user, and its `name` is our display name.
export function toAccount(user: { id: string; email: string; name: string }): Account {
  return { id: user.id, email: user.email, displayName: user.name };
}

export interface CreateAccountOptions {
  // Write inside the caller's transaction, such as accepting an invite.
  tx?: Transaction;
  // The address is proven, as when an Email Invite's link was followed, so
  // password resets can trust it (ADR 0003, #43).
  emailProven?: boolean;
  // The terms of use agreed to at creation (#43).
  terms?: { version: string; acceptedAt: Date };
}

const uniqueViolation = "23505";

// #32 says to call Better Auth's server API, but its sign-up endpoint
// refuses while disableSignUp is on, so this writes the same two records
// its sign-up does, in one transaction: the Account, then its password
// credential, hashed by Better Auth. Re-check it against Better Auth's
// sign-up when upgrading.
export async function createAccount(
  auth: Auth,
  db: Database,
  input: { email: string; password: string; displayName: string },
  options: CreateAccountOptions = {},
): Promise<Account> {
  const context = await auth.$context;
  const { minPasswordLength, maxPasswordLength } = context.password.config;
  if (input.password.length < minPasswordLength || input.password.length > maxPasswordLength) {
    throw new InvalidPasswordLengthError(minPasswordLength, maxPasswordLength);
  }
  const email = normaliseEmail(input.email);
  const password = await context.password.hash(input.password);
  const write = async (tx: Transaction) => {
    const [taken] = await tx
      .select({ id: authSchema.account.id })
      .from(authSchema.account)
      .where(eq(authSchema.account.email, email));
    if (taken) throw new AccountEmailTakenError();
    const [user] = await tx
      .insert(authSchema.account)
      .values({
        email,
        name: input.displayName,
        emailVerified: options.emailProven ?? false,
        termsVersion: options.terms?.version ?? null,
        termsAcceptedAt: options.terms?.acceptedAt ?? null,
      })
      .returning();
    if (!user) throw new Error("Inserting the Account returned no row");
    await tx
      .insert(authSchema.credential)
      .values({ userId: user.id, providerId: "credential", accountId: user.id, password });
    return toAccount(user);
  };
  try {
    // A savepoint inside the caller's transaction, so a taken email can be
    // reported without aborting it.
    return options.tx ? await options.tx.transaction(write) : await db.transaction(write);
  } catch (error) {
    // Another create for the same email won the race.
    if (hasCode(error, uniqueViolation)) throw new AccountEmailTakenError();
    throw error;
  }
}

function hasCode(error: unknown, code: string): boolean {
  for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === code) return true;
  }
  return false;
}
