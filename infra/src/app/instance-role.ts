import * as iam from "aws-cdk-lib/aws-iam";
import { MIN_VERSION_PARAMETERS, SECURE_PARAMETERS, parameterName } from "../settings.ts";
import { type AppParts, parameterArn, READ_PARAMETERS } from "./parts.ts";

// The instance's own permissions: pull its image, read its config, send
// email, write logs.
export function instanceRole(parts: AppParts): iam.Role {
  const { stack, data } = parts;
  const role = new iam.Role(stack, "InstanceRole", {
    assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
    description: "API instance: pull its image, read its config, send email, write logs",
  });
  parts.repository.grantPull(role);
  const ownParameters = [...SECURE_PARAMETERS, ...MIN_VERSION_PARAMETERS].map((name) =>
    parameterArn(stack, parameterName(name)),
  );
  role.addToPolicy(new iam.PolicyStatement({ actions: READ_PARAMETERS, resources: ownParameters }));
  // AmazonSSMManagedInstanceCore (Session Manager, Run Command, Patch
  // Manager) also allows reading every parameter in the account. The
  // server may read only its own.
  role.addToPolicy(
    new iam.PolicyStatement({
      effect: iam.Effect.DENY,
      actions: [...READ_PARAMETERS, "ssm:GetParametersByPath"],
      notResources: ownParameters,
    }),
  );
  role.addToPolicy(
    new iam.PolicyStatement({
      actions: ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"],
      resources: [data.databaseSecretArn],
    }),
  );
  data.emailIdentity.grantSendEmail(role);
  for (const group of [parts.containerLogs, parts.systemLogs]) {
    group.grantWrite(role);
    group.grant(role, "logs:DescribeLogStreams");
  }
  parts.deployBucket.grantRead(role, "deploy/*");
  return role;
}
