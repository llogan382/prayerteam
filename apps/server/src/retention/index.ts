// Retention (#35, ADR 0008): the Church settings routes for the retention
// period, and the daily purge of expired Archived Prayer Requests.
import type { AppConfig } from "../config.ts";
import { churchSettingsRoutes } from "./church-settings-routes.ts";
import { retentionPurgeJob } from "./job.ts";

export function retention(config: AppConfig) {
  return { jobs: [retentionPurgeJob], routes: churchSettingsRoutes(config.database, config.clock) };
}
