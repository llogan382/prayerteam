import type { Database } from "@prayerteam/db";
import type { Account } from "@prayerteam/domain";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createAuth } from "./auth.ts";
import type { AuthConfig } from "./config.ts";
import { createAccount, type CreateAccountOptions } from "./create-account.ts";
import { mountAuthEndpoints, requireSession, signInOnReply } from "./http.ts";

// The Accounts module: the only thing outside src/auth that knows Better
// Auth exists (ADR 0003). Its instance, internal adapter, header and cookie
// translation and email normalisation all stay behind this interface, so a
// Better Auth upgrade is re-checked here and in test/auth.test.ts,
// test/create-account.test.ts, test/sessions.test.ts and test/origins.test.ts,
// nowhere else.
export { type AuthConfig, appOrigin, offlineAuthConfig } from "./config.ts";
export { AccountEmailTakenError } from "./create-account.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    // Opts a route out of authentication. Every other /api route needs a
    // valid session (#32).
    public?: boolean;
  }
  interface FastifyRequest {
    // The signed-in Account, on every non-public route. request.viewer
    // (src/viewer.ts) adds its Member, Church, Teams and Blocks (ADR 0004).
    account: Account;
    // The session it signed in with, which a push token belongs to (#22).
    sessionId: string;
  }
}

export interface Accounts {
  // Create Account (#32): the only way an Account comes into existence,
  // since open sign-up is off. The joining flows (Invite Link, Email Invite)
  // and the seed call it. The email is normalised; a taken one (whatever
  // its case) throws AccountEmailTakenError, even when two creates race.
  create(
    input: { email: string; password: string; displayName: string },
    options?: CreateAccountOptions,
  ): Promise<Account>;
  // Signs an Account in on this request's reply, as POST
  // /api/auth/sign-in/email does: the session cookie is set (#43).
  signIn(request: FastifyRequest, reply: FastifyReply, credentials: { email: string; password: string }): Promise<void>;
  // Revoke all sessions for an Account (#32): every device is signed out,
  // and the very next request from any of them gets 401. Member removal
  // and Account deletion (#23) delete the rows in their own transactions
  // (packages/db), and password reset and change revoke sessions inside
  // Better Auth (ADR 0003).
  revokeAllSessions(accountId: string): Promise<void>;
  // Whether `password` is the Account's own, for steps that ask for it
  // again, such as deleting the Account (#23).
  verifyPassword(accountId: string, password: string): Promise<boolean>;
  // Adds, on `api` (the /api scope), Better Auth's endpoints under
  // /api/auth/* and the onRequest hook that authenticates every non-public
  // route and sets request.account. Hooks run in the order they are added,
  // so add the app version check first.
  mount(api: FastifyInstance): void;
}

export function createAccounts(db: Database, config: AuthConfig): Accounts {
  // Better Auth's background work, such as reset emails, finished before
  // the app closes so a shutdown doesn't drop an email.
  const background = new Set<Promise<unknown>>();
  const auth = createAuth(db, config, (work) => {
    background.add(work);
    void work.finally(() => background.delete(work));
  });
  return {
    create: (input, options) => createAccount(auth, db, input, options),
    signIn: (request, reply, credentials) => signInOnReply(auth, request, reply, credentials),
    async revokeAllSessions(accountId) {
      const context = await auth.$context;
      await context.internalAdapter.deleteUserSessions(accountId);
    },
    async verifyPassword(accountId, password) {
      const context = await auth.$context;
      const credentials = await context.internalAdapter.findAccounts(accountId);
      const hash = credentials.find((credential) => credential.providerId === "credential")?.password;
      return hash ? context.password.verify({ hash, password }) : false;
    },
    mount(api) {
      api.addHook("onRequest", requireSession(auth));
      api.addHook("onClose", async () => {
        await Promise.allSettled(background);
      });
      mountAuthEndpoints(api, auth, config.baseUrl);
    },
  };
}
