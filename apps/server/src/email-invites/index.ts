// Email Invites (#43): the email job, the routes, and the role-carrying
// send #36 calls, wired from the app's config.
import { sendChurchAdminInvite } from "@prayerteam/db/public";
import { normaliseEmail } from "@prayerteam/domain";
import type { FastifyPluginAsync } from "fastify";
import type { AppConfig } from "../config.ts";
import type { JobRunner } from "../jobs/runner.ts";
import { written } from "../outcome.ts";
import { emailInviteAdminRoutes } from "./admin-routes.ts";
import { sendEmailInviteJob } from "./job.ts";
import { emailInvitePublicRoutes } from "./public-routes.ts";

declare module "fastify" {
  interface FastifyInstance {
    // The Platform Admin's way to appoint a Church Admin (#36): an Email
    // Invite carrying the role, emailed like any other. #36's routes check
    // the Platform Admin first.
    inviteChurchAdmin(churchId: string, email: string): Promise<{ id: string }>;
  }
}

export function emailInvites(config: AppConfig) {
  const sendJob = sendEmailInviteJob(config.auth);
  const { database: db, clock } = config;
  const deps = { db, clock, dailyLimit: config.emailInviteDailyLimit ?? 50, sendJob };
  const routes: FastifyPluginAsync = async (api) => {
    await api.register(emailInviteAdminRoutes(deps));
    await api.register(emailInvitePublicRoutes({ ...deps, rateLimit: config.auth.rateLimit }));
  };
  const inviteChurchAdmin = (jobs: JobRunner) => (churchId: string, email: string) =>
    db.transaction(async (tx) => {
      const sent = written(await sendChurchAdminInvite(tx, churchId, normaliseEmail(email), new Date(clock.now())));
      await jobs.enqueue(sendJob, { inviteId: sent.id }, { tx });
      return sent;
    });
  return { jobs: [sendJob], routes, inviteChurchAdmin };
}
