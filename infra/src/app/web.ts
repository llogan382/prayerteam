import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as cr from "aws-cdk-lib/custom-resources";
import { ORIGIN_SECRET_PARAMETER } from "../settings.ts";
import { spaRewriteFunctionCode } from "../spa-rewrite.ts";
import { type AppParts, parameterArn } from "./parts.ts";

// The header CloudFront adds to /api/* and Caddy requires, so other
// CloudFront distributions (which share the prefix list) can't reach us.
// deploy/caddy/Caddyfile checks it by name; a test keeps the two in step.
export const ORIGIN_SECRET_HEADER = "X-Origin-Secret";

// One distribution: the web build from S3, and /api/* to the instance.
export function web(parts: AppParts): cloudfront.Distribution {
  const { stack, data, settings } = parts;
  const spaRewrite = new cloudfront.Function(stack, "SpaRewrite", {
    comment: "Rewrite extension-less app paths to /index.html (ADR 0001)",
    code: cloudfront.FunctionCode.fromInline(spaRewriteFunctionCode),
    runtime: cloudfront.FunctionRuntime.JS_2_0,
  });

  const distribution = new cloudfront.Distribution(stack, "Web", {
    comment: "Prayer Team web app and /api",
    domainNames: [settings.domain],
    certificate: data.certificate,
    minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    defaultBehavior: {
      origin: origins.S3BucketOrigin.withOriginAccessControl(parts.webBucket),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
      functionAssociations: [
        { function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
      ],
    },
    additionalBehaviors: {
      "/api/*": {
        origin: new origins.HttpOrigin(settings.originDomain, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
          originSslProtocols: [cloudfront.OriginSslPolicy.TLS_V1_2],
          customHeaders: { [ORIGIN_SECRET_HEADER]: originSecret(parts) },
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      },
    },
  });

  new route53.ARecord(stack, "WebRecord", {
    zone: data.zone,
    recordName: settings.domain,
    target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
  });
  return distribution;
}

// The origin secret is a SecureString. CloudFormation can't resolve
// ssm-secure references in CloudFront properties, so a custom resource
// reads the pinned version at deploy time. The value still ends up in the
// distribution's config, which only account admins can read.
function originSecret(parts: AppParts): string {
  const { stack } = parts;
  const versioned = `${ORIGIN_SECRET_PARAMETER}:${parts.settings.originSecretVersion}`;
  const reader = new cr.AwsCustomResource(stack, "OriginSecret", {
    onUpdate: {
      service: "SSM",
      action: "getParameter",
      parameters: { Name: versioned, WithDecryption: true },
      physicalResourceId: cr.PhysicalResourceId.of(versioned),
      outputPaths: ["Parameter.Value"],
    },
    policy: cr.AwsCustomResourcePolicy.fromSdkCalls({
      resources: [parameterArn(stack, ORIGIN_SECRET_PARAMETER)],
    }),
    installLatestAwsSdk: false,
    logGroup: new logs.LogGroup(stack, "OriginSecretLogs", { retention: logs.RetentionDays.TWO_WEEKS }),
  });
  return reader.getResponseField("Parameter.Value");
}
