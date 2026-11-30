import { Duration } from "aws-cdk-lib";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as route53 from "aws-cdk-lib/aws-route53";
import { instanceUserData } from "../user-data.ts";
import { instanceRole } from "./instance-role.ts";
import { type AppParts, PATCH_GROUP } from "./parts.ts";

const AL2023_ARM64_AMI = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64";

// One t4g.micro behind an Elastic IP, reachable only through CloudFront
// and Session Manager.
export function apiInstance(parts: AppParts): ec2.Instance {
  const { stack, data, settings } = parts;
  const role = instanceRole(parts);
  const [publicSubnet] = data.vpc.publicSubnets;
  if (!publicSubnet) throw new Error("The VPC has no public subnet");

  const instance = new ec2.Instance(stack, "Api", {
    vpc: data.vpc,
    vpcSubnets: { subnets: [publicSubnet] },
    instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
    // Resolved by EC2 at launch, so a new AMI release never shows up as an
    // instance replacement in `cdk diff`. Patch Manager keeps it current.
    machineImage: ec2.MachineImage.resolveSsmParameterAtLaunch(AL2023_ARM64_AMI, {
      os: ec2.OperatingSystemType.LINUX,
    }),
    securityGroup: data.apiSecurityGroup,
    role,
    // IMDSv2 only. Hop limit 2 so containers on Docker's bridge network can
    // still get the instance role's credentials.
    httpTokens: ec2.HttpTokens.REQUIRED,
    httpPutResponseHopLimit: 2,
    ssmSessionPermissions: true,
    blockDevices: [
      {
        deviceName: "/dev/xvda",
        volume: ec2.BlockDeviceVolume.ebs(16, {
          encrypted: true,
          volumeType: ec2.EbsDeviceVolumeType.GP3,
        }),
      },
    ],
    userData: ec2.UserData.custom(
      [
        "#!/bin/bash",
        ...instanceUserData({
          systemLogGroup: parts.systemLogs.logGroupName,
          containerLogGroup: parts.containerLogs.logGroupName,
        }),
      ].join("\n"),
    ),
  });
  instance.instance.addPropertyOverride("Tags", [
    { Key: "Name", Value: "prayerteam-api" },
    { Key: "PatchGroup", Value: PATCH_GROUP },
  ]);

  const address = new ec2.CfnEIP(stack, "ApiAddress", { domain: "vpc" });
  new ec2.CfnEIPAssociation(stack, "ApiAddressAssociation", {
    allocationId: address.attrAllocationId,
    instanceId: instance.instanceId,
  });

  // Auto-recovery: a failed system status check moves the instance to new
  // hardware, keeping its ID, Elastic IP and volume.
  new cloudwatch.Alarm(stack, "ApiRecovery", {
    alarmDescription: "Recover the API instance when its system status check fails",
    metric: new cloudwatch.Metric({
      namespace: "AWS/EC2",
      metricName: "StatusCheckFailed_System",
      dimensionsMap: { InstanceId: instance.instanceId },
      statistic: "Maximum",
      period: Duration.minutes(1),
    }),
    evaluationPeriods: 2,
    threshold: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  }).addAlarmAction(new cwActions.Ec2Action(cwActions.Ec2InstanceAction.RECOVER));

  new route53.ARecord(stack, "OriginRecord", {
    zone: data.zone,
    recordName: settings.originDomain,
    target: route53.RecordTarget.fromIpAddresses(address.ref),
    ttl: Duration.minutes(5),
  });
  return instance;
}
