import { MinimumVersions } from "@prayerteam/domain";
import type { Clock } from "../jobs/define.ts";
import type { MinimumVersionsProvider } from "../version-check.ts";
import type { SettingsSource } from "./settings-source.ts";

// How long the minimums are kept before SSM is read again, so raising one
// needs no deploy (#15, #34).
const refreshMs = 5 * 60_000;

// The per-platform minimum app versions from SSM. Read once at startup
// (missing or invalid values stop it), then again on the first request after
// each refresh interval. A failed refresh keeps the last good values and is
// retried after the next interval.
export async function ssmMinimumVersions(
  source: SettingsSource,
  names: { ios: string; android: string },
  clock: Clock,
): Promise<MinimumVersionsProvider> {
  const read = async () => {
    const found = await source.parameters([names.ios, names.android]);
    for (const name of [names.ios, names.android]) {
      if (!found.has(name)) throw new Error(`SSM parameter ${name} must be set`);
    }
    return MinimumVersions.parse({ ios: found.get(names.ios), android: found.get(names.android) });
  };

  let current = await read();
  let readAt = clock.now();
  return async () => {
    if (clock.now() - readAt >= refreshMs) {
      readAt = clock.now();
      current = await read().catch(() => current);
    }
    return current;
  };
}
