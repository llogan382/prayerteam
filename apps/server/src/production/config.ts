// The server's config in production (#34): secrets and minimum versions from
// SSM under SSM_PREFIX, the database login from the RDS-managed secret, and
// the rest from the environment the deploy document writes
// (infra/src/app/deploy-document.ts). Anything missing stops startup with an
// error naming it, so a misconfigured deploy fails its readiness check.
import { readFile } from "node:fs/promises";
import { type Connection, rotatingConnection, type SecretLogin } from "@prayerteam/db";
import { z } from "zod";
import { sesEmailSender } from "../email.ts";
import type { Clock } from "../jobs/define.ts";
import { expoPushSender } from "../notifications/push-sender.ts";
import { type Environment, proxyHops, required, type ServerConfig } from "../server-config.ts";
import { ssmMinimumVersions } from "./minimum-versions.ts";
import type { SettingsSource } from "./settings-source.ts";

const RdsSecret = z.object({ username: z.string().min(1), password: z.string().min(1) });

// The RDS database, its login re-read from Secrets Manager after a refused
// login, so the managed rotation needs no restart. TLS is verified against
// the RDS CA bundle in the image (DATABASE_CA_FILE).
export async function productionConnection(env: Environment, source: SettingsSource): Promise<Connection> {
  const secretArn = required(env, "DATABASE_SECRET_ARN");
  const readSecret = async (): Promise<SecretLogin> => {
    const parsed = RdsSecret.safeParse(JSON.parse(await source.secret(secretArn)));
    // Never the secret's value in the message.
    if (!parsed.success) throw new Error(`Secret ${secretArn} must hold a username and a password`);
    return parsed.data;
  };
  const connection = await rotatingConnection(
    {
      host: required(env, "DATABASE_HOST"),
      port: Number(required(env, "DATABASE_PORT")),
      database: required(env, "DATABASE_NAME"),
      ssl: { ca: await readFile(required(env, "DATABASE_CA_FILE"), "utf8") },
    },
    readSecret,
  );
  return { connection };
}

export async function productionConfig(env: Environment, source: SettingsSource, clock: Clock): Promise<ServerConfig> {
  const prefix = required(env, "SSM_PREFIX");
  const region = required(env, "AWS_REGION");
  const baseUrl = required(env, "AUTH_BASE_URL");
  const trustProxy = proxyHops(required(env, "TRUST_PROXY_HOPS"));
  const from = required(env, "EMAIL_FROM");

  const names = { authSecret: `${prefix}/better-auth-secret`, expoAccessToken: `${prefix}/expo-access-token` };
  const found = await source.parameters(Object.values(names));
  const parameter = (name: string) => {
    const value = found.get(name);
    if (!value) throw new Error(`SSM parameter ${name} must be set`);
    return value;
  };

  return {
    connection: await productionConnection(env, source),
    app: {
      trustProxy,
      minimumVersions: await ssmMinimumVersions(
        source,
        { ios: `${prefix}/min-version/ios`, android: `${prefix}/min-version/android` },
        clock,
      ),
      push: expoPushSender(parameter(names.expoAccessToken)),
      auth: {
        secret: parameter(names.authSecret),
        baseUrl,
        trustedOrigins: [baseUrl],
        email: sesEmailSender({ region, from }),
        rateLimit: true,
      },
    },
  };
}
