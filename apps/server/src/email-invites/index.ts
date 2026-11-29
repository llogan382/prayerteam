// Email Invites (#43): the email job and the routes, wired from the app's
// config.
import type { FastifyPluginAsync } from "fastify";
import type { AppConfig } from "../config.ts";
import { emailInviteAdminRoutes } from "./admin-routes.ts";
import { sendEmailInviteJob } from "./job.ts";
import { emailInvitePublicRoutes } from "./public-routes.ts";

export function emailInvites(config: AppConfig) {
  const sendJob = sendEmailInviteJob(config.auth);
  const deps = { db: config.database, clock: config.clock, dailyLimit: config.emailInviteDailyLimit ?? 50, sendJob };
  const routes: FastifyPluginAsync = async (api) => {
    await api.register(emailInviteAdminRoutes(deps));
    await api.register(emailInvitePublicRoutes({ ...deps, rateLimit: config.auth.rateLimit }));
  };
  return { jobs: [sendJob], routes };
}
