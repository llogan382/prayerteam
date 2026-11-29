import { CfnOutput, Stack, type StackProps } from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { apiInstance } from "./app/api-instance.ts";
import { deployDocument } from "./app/deploy-document.ts";
import { deployRole } from "./app/deploy-role.ts";
import type { AppParts } from "./app/parts.ts";
import { patching } from "./app/patching.ts";
import { web } from "./app/web.ts";
import type { DataStack } from "./data-stack.ts";
import { SSM_PREFIX, type Settings } from "./settings.ts";

export interface AppStackProps extends StackProps {
  settings: Settings;
  data: DataStack;
}

// The part that changes with the app: instance, image registry, web
// hosting, deploy access, logs and patching. Nothing here holds data that
// can't be rebuilt. Each piece is in ./app.
export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);
    const privateBucket = { blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true };
    const parts: AppParts = {
      stack: this,
      settings: props.settings,
      data: props.data,
      repository: new ecr.Repository(this, "ServerImages", {
        imageTagMutability: ecr.TagMutability.IMMUTABLE,
        lifecycleRules: [{ description: "Keep the last 10 images", maxImageCount: 10 }],
      }),
      webBucket: new s3.Bucket(this, "WebBucket", privateBucket),
      deployBucket: new s3.Bucket(this, "DeployBucket", privateBucket),
      containerLogs: this.logGroup("Containers"),
      systemLogs: this.logGroup("System"),
    };

    const instance = apiInstance(parts);
    patching(this, instance);
    const distribution = web(parts);
    const document = deployDocument(parts);
    const role = deployRole(parts, instance, distribution, document);

    // What the deploy workflow needs. It reads them from the stack's outputs
    // through the CDK bootstrap lookup role, so the deploy role itself needs
    // no read access.
    const outputs: Record<string, string> = {
      DeployRoleArn: role.roleArn,
      ImageRepositoryUri: parts.repository.repositoryUri,
      DeployBucketName: parts.deployBucket.bucketName,
      WebBucketName: parts.webBucket.bucketName,
      DistributionId: distribution.distributionId,
      InstanceId: instance.instanceId,
      DeployDocumentName: document.ref,
      WebUrl: `https://${props.settings.domain}`,
    };
    for (const [name, value] of Object.entries(outputs)) new CfnOutput(this, name, { value });
  }

  private logGroup(name: string): logs.LogGroup {
    return new logs.LogGroup(this, `${name}Logs`, {
      logGroupName: `${SSM_PREFIX}/${name.toLowerCase()}`,
      retention: logs.RetentionDays.TWO_WEEKS,
    });
  }
}
