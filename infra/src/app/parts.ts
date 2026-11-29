import type { Stack } from "aws-cdk-lib";
import type * as ecr from "aws-cdk-lib/aws-ecr";
import type * as logs from "aws-cdk-lib/aws-logs";
import type * as s3 from "aws-cdk-lib/aws-s3";
import type { DataStack } from "../data-stack.ts";
import type { Settings } from "../settings.ts";

// What the AppStack's pieces share. Every piece creates its constructs
// directly on `stack`, so their logical IDs are the ones they always had.
export interface AppParts {
  stack: Stack;
  settings: Settings;
  data: DataStack;
  repository: ecr.Repository;
  webBucket: s3.Bucket;
  // compose file, Caddyfile and deploy.sh, uploaded on every deploy.
  deployBucket: s3.Bucket;
  containerLogs: logs.LogGroup;
  systemLogs: logs.LogGroup;
}

export const PATCH_GROUP = "prayerteam-prod";
export const READ_PARAMETERS = ["ssm:GetParameter", "ssm:GetParameters"];
// Where the deploy document writes the server's environment on the instance.
export const SERVER_ENV_FILE = "/opt/prayerteam/server.env";

export function parameterArn(stack: Stack, name: string): string {
  return stack.formatArn({ service: "ssm", resource: "parameter", resourceName: name.slice(1) });
}
