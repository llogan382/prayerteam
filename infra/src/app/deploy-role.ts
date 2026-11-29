import { Duration } from "aws-cdk-lib";
import type * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import type * as ec2 from "aws-cdk-lib/aws-ec2";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as ssm from "aws-cdk-lib/aws-ssm";
import { REGION } from "../settings.ts";
import type { AppParts } from "./parts.ts";

const DEPLOY_ROLE_NAME = "prayerteam-github-deploy";

// GitHub Actions signs in through OIDC. Only `main` of this repository
// can assume the role, so forks and branches can't deploy.
export function deployRole(
  parts: AppParts,
  instance: ec2.Instance,
  distribution: cloudfront.Distribution,
  deployDocument: ssm.CfnDocument,
): iam.Role {
  const { stack } = parts;
  const github = new iam.OidcProviderNative(stack, "GitHubOidc", {
    url: "https://token.actions.githubusercontent.com",
    clientIds: ["sts.amazonaws.com"],
  });
  const role = new iam.Role(stack, "DeployRole", {
    roleName: DEPLOY_ROLE_NAME,
    description: "GitHub Actions deploys from main",
    maxSessionDuration: Duration.hours(1),
    assumedBy: new iam.WebIdentityPrincipal(github.oidcProviderArn, {
      StringEquals: {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": `repo:${parts.settings.githubRepo}:ref:refs/heads/main`,
      },
    }),
  });
  parts.repository.grantPullPush(role);
  parts.deployBucket.grantPut(role, "deploy/*");
  parts.webBucket.grantReadWrite(role);
  distribution.grantCreateInvalidation(role);
  role.addToPolicy(
    new iam.PolicyStatement({
      actions: ["ssm:SendCommand"],
      resources: [
        stack.formatArn({ service: "ec2", resource: "instance", resourceName: instance.instanceId }),
        stack.formatArn({ service: "ssm", resource: "document", resourceName: deployDocument.ref }),
      ],
    }),
  );
  role.addToPolicy(
    new iam.PolicyStatement({
      // Waiting for the deploy command and showing its output. It has no
      // resource-level permissions.
      actions: ["ssm:GetCommandInvocation"],
      resources: ["*"],
    }),
  );
  role.addToPolicy(
    new iam.PolicyStatement({
      // `cdk deploy` works through the bootstrap roles.
      actions: ["sts:AssumeRole"],
      resources: [`arn:aws:iam::${stack.account}:role/cdk-hnb659fds-*-role-${stack.account}-${REGION}`],
    }),
  );
  return role;
}
