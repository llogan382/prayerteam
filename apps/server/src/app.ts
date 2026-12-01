import { productName } from "@prayerteam/domain";
import swagger from "@fastify/swagger";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import serverPackage from "../package.json" with { type: "json" };
import { type Accounts, createAccounts } from "./auth/accounts.ts";
import type { AppConfig } from "./config.ts";
import { type JobRunner, startJobRunner, stoppedJobRunner } from "./jobs/runner.ts";
import { accountDeletionRoutes } from "./account-deletion.ts";
import { blockRoutes } from "./blocks.ts";
import { churchMemberRoutes } from "./church-members.ts";
import { churchSettingsRoutes } from "./church-settings.ts";
import { churchMembershipRoutes } from "./church-membership.ts";
import { emailInvites } from "./email-invites/index.ts";
import { notifications, type Notify } from "./notifications/index.ts";
import { notificationRoutes } from "./notifications/routes.ts";
import { notificationSettingsRoutes } from "./notifications/settings-routes.ts";
import { redactingLogger } from "./logging.ts";
import { commentRoutes } from "./comments.ts";
import { coreRoutes } from "./core-routes.ts";
import { openApiComponents, transformRoute } from "./openapi.ts";
import { placeholderRoutes } from "./placeholder.ts";
import { prayedMarkRoutes } from "./prayed-marks.ts";
import { prayerRequestRoutes } from "./prayer-requests.ts";
import { retentionPurgeJob } from "./retention-job.ts";
import { handleProblems } from "./problems.ts";
import { teamRoutes } from "./teams.ts";
import { updateRoutes } from "./updates.ts";
import { appVersionCheck } from "./version-check.ts";
import { viewerHook } from "./viewer.ts";
import { weeklySummaryRoutes } from "./weekly-summary/routes.ts";

export type { AppConfig } from "./config.ts";

declare module "fastify" {
  interface FastifyInstance {
    // Server-side Account operations, such as creating an Account.
    accounts: Accounts;
    // Enqueues background jobs (#34).
    jobs: JobRunner;
    // Records a notification event in a write's transaction (#22).
    notify: Notify;
  }
}

// Builds a ready Fastify instance without listening. Tests call it with
// inject(); main.ts is the only caller that listens.
export async function buildApp(config: AppConfig) {
  const app = Fastify({
    logger: redactingLogger(config.logger),
    // Hop 0 is the socket's peer; each trusted hop lets Fastify read one
    // more address back from the end of X-Forwarded-For.
    trustProxy: (_address, hop) => hop < config.trustProxy,
  }).withTypeProvider<ZodTypeProvider>();
  const accounts = createAccounts(config.database, config.auth);
  app.decorate("accounts", accounts);
  const invites = emailInvites(config);
  const notices = notifications(config);
  const jobs = config.jobRunner
    ? await startJobRunner(config.jobRunner, {
        jobs: [...invites.jobs, ...notices.jobs, retentionPurgeJob, ...(config.testJobs ?? [])],
        clock: config.clock,
        log: app.log,
        db: config.database,
      })
    : stoppedJobRunner;
  app.decorate("jobs", jobs);
  app.decorate("notify", notices.notifier(jobs));
  app.decorate("inviteChurchAdmin", invites.inviteChurchAdmin(jobs));
  // In-flight jobs finish, within the grace period, before the pools close.
  app.addHook("onClose", () => jobs.stop());
  // Requests are validated and responses serialized through their Zod
  // schemas from `domain`, so the app and the API share one contract.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  handleProblems(app);
  // Collects every route registered after it into the OpenAPI document
  // (src/openapi.ts), converting the Zod schemas to JSON Schema and adding
  // the problem+json error response.
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: { title: `${productName} API`, version: serverPackage.version },
      components: openApiComponents,
    },
    transform: transformRoute,
  });

  await app.register(
    async (api) => {
      api.addHook("onRequest", appVersionCheck(config.minimumVersions));
      accounts.mount(api);
      api.addHook("onRequest", viewerHook(config.database));

      await api.register(coreRoutes(config.database, config.minimumVersions, jobs));
      // The Team data routes, which need only the database.
      for (const routes of [
        teamRoutes,
        prayerRequestRoutes,
        prayedMarkRoutes,
        commentRoutes,
        updateRoutes,
        blockRoutes,
        churchMembershipRoutes,
        churchMemberRoutes,
        notificationRoutes,
      ])
        await api.register(routes(config.database));
      await api.register(notificationSettingsRoutes(config.database, config.clock));
      await api.register(weeklySummaryRoutes(config.database, config.clock));
      await api.register(churchSettingsRoutes(config.database, config.clock));
      await api.register(accountDeletionRoutes(config.database, config.clock, config.auth.rateLimit));
      await api.register(invites.routes);

      await api.register(placeholderRoutes);

      if (config.testRoutes) await api.register(config.testRoutes);
    },
    { prefix: "/api" },
  );

  await app.ready();
  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
