import * as ssm from "aws-cdk-lib/aws-ssm";
import { DB_NAME } from "../data/database.ts";
import { ORIGIN_SECRET_PARAMETER, REGION, SSM_PREFIX } from "../settings.ts";
import { type AppParts, SERVER_ENV_FILE } from "./parts.ts";

// The only command the deploy role may run on the instance: write the
// server's environment, fetch the deploy files and run deploy.sh for one
// image SHA.
export function deployDocument(parts: AppParts): ssm.CfnDocument {
  const { stack, data } = parts;
  // Everything the server image reads from its environment (the contract
  // in deploy/README.md). Secrets and minimum versions come from SSM.
  const serverEnvironment: Record<string, string> = {
    NODE_ENV: "production",
    AWS_REGION: REGION,
    SSM_PREFIX,
    DATABASE_HOST: data.database.attrEndpointAddress,
    DATABASE_PORT: data.database.attrEndpointPort,
    DATABASE_NAME: DB_NAME,
    DATABASE_SECRET_ARN: data.databaseSecretArn,
    // The web domain: the auth cookie's origin behind CloudFront (ADR 0003).
    AUTH_BASE_URL: `https://${parts.settings.domain}`,
    // The SES domain identity (PrayerTeamData) is the hosted zone. Docker's env_file takes
    // the value as written, spaces and all.
    EMAIL_FROM: `Prayer Team <no-reply@${parts.settings.hostedZoneName}>`,
    // CloudFront, then Caddy, append to X-Forwarded-For (deploy/README.md).
    TRUST_PROXY_HOPS: "2",
  };
  const deployEnvironment: Record<string, string> = {
    AWS_REGION: REGION,
    IMAGE_REPOSITORY: parts.repository.repositoryUri,
    ORIGIN_SECRET_PARAMETER,
    ORIGIN_DOMAIN: parts.settings.originDomain,
    SERVER_ENV_FILE,
  };
  const assignments = (env: Record<string, string>) => Object.entries(env).map(([key, value]) => `${key}=${value}`);

  return new ssm.CfnDocument(stack, "DeployDocument", {
    documentType: "Command",
    updateMethod: "NewVersion",
    content: {
      schemaVersion: "2.2",
      description: "Deploy one Prayer Team server image by commit SHA",
      parameters: {
        sha: { type: "String", allowedPattern: "^[0-9a-f]{7,40}$" },
      },
      mainSteps: [
        {
          action: "aws:runShellScript",
          name: "deploy",
          inputs: {
            timeoutSeconds: "900",
            runCommand: [
              "set -eu",
              `aws s3 cp --recursive --only-show-errors s3://${parts.deployBucket.bucketName}/deploy/ /opt/prayerteam/`,
              "chmod +x /opt/prayerteam/deploy.sh",
              `cat > ${SERVER_ENV_FILE} <<'EOF'`,
              ...assignments(serverEnvironment),
              "EOF",
              [...assignments(deployEnvironment), "/opt/prayerteam/deploy.sh {{ sha }}"].join(" "),
            ],
          },
        },
      ],
    },
  });
}
