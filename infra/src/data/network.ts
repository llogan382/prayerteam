import type { Stack } from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";

// CloudFront's origin-facing managed prefix list
// (com.amazonaws.global.cloudfront.origin-facing) in us-east-1.
export const CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST = "pl-3b927c52";

// The VPC and the API instance's and database's security groups, created on
// `stack` so their logical IDs stay as they were.
export function network(stack: Stack) {
  // Two AZs because an RDS subnet group needs them. No NAT gateways and no
  // interface endpoints: the instance reaches AWS, Expo and SES through the
  // internet gateway from its public subnet.
  const vpc = new ec2.Vpc(stack, "Vpc", {
    maxAzs: 2,
    natGateways: 0,
    restrictDefaultSecurityGroup: false,
    subnetConfiguration: [
      { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
      { name: "isolated", subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
    ],
  });

  const apiSecurityGroup = new ec2.SecurityGroup(stack, "ApiSecurityGroup", {
    vpc,
    description: "API instance: 443 from CloudFront only, 80 for ACME and redirects",
    allowAllOutbound: true,
  });
  apiSecurityGroup.addIngressRule(
    ec2.Peer.prefixList(CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST),
    ec2.Port.tcp(443),
    "HTTPS from CloudFront origin-facing servers",
  );
  apiSecurityGroup.addIngressRule(
    ec2.Peer.anyIpv4(),
    ec2.Port.tcp(80),
    "Caddy: Let's Encrypt HTTP-01 and redirect to HTTPS",
  );

  const dbSecurityGroup = new ec2.SecurityGroup(stack, "DatabaseSecurityGroup", {
    vpc,
    description: "RDS Postgres: 5432 from the API instance only",
    allowAllOutbound: false,
  });
  dbSecurityGroup.addIngressRule(apiSecurityGroup, ec2.Port.tcp(5432), "Postgres from the API instance");

  return { vpc, apiSecurityGroup, dbSecurityGroup };
}
