import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { productionConfig } from "../src/production/config.ts";
import type { SettingsSource } from "../src/production/settings-source.ts";

const secretArn = "arn:aws:secretsmanager:us-east-1:111122223333:secret:rds-db-credentials";
const caFile = join(await mkdtemp(join(tmpdir(), "rds-ca-")), "global-bundle.pem");
await writeFile(caFile, "-----BEGIN CERTIFICATE-----\nnot a real one\n-----END CERTIFICATE-----\n");

// What the deploy document writes to server.env (infra/src/app/deploy-document.ts).
const environment = {
  NODE_ENV: "production",
  AWS_REGION: "us-east-1",
  SSM_PREFIX: "/prayerteam/prod",
  DATABASE_HOST: "db.internal",
  DATABASE_PORT: "5432",
  DATABASE_NAME: "prayerteam",
  DATABASE_SECRET_ARN: secretArn,
  DATABASE_CA_FILE: caFile,
  AUTH_BASE_URL: "https://prayerteam.example",
  EMAIL_FROM: "Prayer Team <no-reply@prayerteam.example>",
  TRUST_PROXY_HOPS: "2",
};

// SSM parameters and Secrets Manager secrets held in maps, as the real ones
// would return them.
function fakeSource() {
  const parameters = new Map<string, string>([
    ["/prayerteam/prod/better-auth-secret", "auth-secret-from-ssm-at-least-32-characters"],
    ["/prayerteam/prod/expo-access-token", "expo-token"],
    ["/prayerteam/prod/min-version/ios", "1.2.0"],
    ["/prayerteam/prod/min-version/android", "1.1.0"],
  ]);
  const secrets = new Map([[secretArn, JSON.stringify({ username: "prayerteam", password: "rds-password" })]]);
  const source: SettingsSource = {
    parameters: (names) =>
      Promise.resolve(new Map(names.flatMap((name) => (parameters.has(name) ? [[name, parameters.get(name)!]] : [])))),
    secret: (id) =>
      secrets.has(id) ? Promise.resolve(secrets.get(id)!) : Promise.reject(new Error(`no secret ${id}`)),
  };
  return { source, parameters };
}

describe("the production config", () => {
  it("is built from SSM, Secrets Manager and the environment", async () => {
    const { source } = fakeSource();
    const config = await productionConfig(environment, source, new TestClock());

    expect(config.app.auth.secret).toBe("auth-secret-from-ssm-at-least-32-characters");
    expect(config.app.auth.baseUrl).toBe("https://prayerteam.example");
    expect(config.app.auth.trustedOrigins).toEqual(["https://prayerteam.example"]);
    expect(config.app.trustProxy).toBe(2);
    expect(await config.app.minimumVersions()).toEqual({ ios: "1.2.0", android: "1.1.0" });

    expect(config.connection).toMatchObject({
      connection: { host: "db.internal", port: 5432, database: "prayerteam", user: "prayerteam" },
    });
    const { password } = "connection" in config.connection ? config.connection.connection : {};
    expect(typeof password === "function" ? await password() : password).toBe("rds-password");
  });

  it("fails naming a required parameter that is missing", async () => {
    const { source, parameters } = fakeSource();
    parameters.delete("/prayerteam/prod/expo-access-token");
    await expect(productionConfig(environment, source, new TestClock())).rejects.toThrow(
      "/prayerteam/prod/expo-access-token",
    );
  });

  it("fails naming a required environment variable that is missing", async () => {
    const { source } = fakeSource();
    const { AUTH_BASE_URL: _, ...withoutBaseUrl } = environment;
    await expect(productionConfig(withoutBaseUrl, source, new TestClock())).rejects.toThrow("AUTH_BASE_URL");
  });

  it("picks up a changed minimum version after its refresh interval", async () => {
    const { source, parameters } = fakeSource();
    const clock = new TestClock("2027-06-01T09:00:00Z");
    const config = await productionConfig(environment, source, clock);
    parameters.set("/prayerteam/prod/min-version/ios", "2.0.0");

    await clock.setTime("2027-06-01T09:04:00Z");
    expect(await config.app.minimumVersions()).toEqual({ ios: "1.2.0", android: "1.1.0" });

    await clock.setTime("2027-06-01T09:06:00Z");
    expect(await config.app.minimumVersions()).toEqual({ ios: "2.0.0", android: "1.1.0" });
  });
});
