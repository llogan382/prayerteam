import { Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST } from "../src/data/network.ts";
import { synth } from "./stacks.ts";

const { data, app, apiSecurityGroupId } = synth();

// Every inbound rule on the API group, whether CDK wrote it inline or as a
// separate SecurityGroupIngress resource.
function apiIngress() {
  const group = data.findResources("AWS::EC2::SecurityGroup")[apiSecurityGroupId]!;
  const separate = Object.values(data.findResources("AWS::EC2::SecurityGroupIngress"))
    .filter((r) => r.Properties.GroupId["Fn::GetAtt"]?.[0] === apiSecurityGroupId)
    .map((r) => r.Properties);
  const rules = [...(group.Properties.SecurityGroupIngress ?? []), ...separate] as Record<string, unknown>[];
  return rules.map(({ FromPort, ToPort, IpProtocol, CidrIp, CidrIpv6, SourcePrefixListId, SourceSecurityGroupId }) => ({
    IpProtocol,
    FromPort,
    ToPort,
    source: CidrIp ?? CidrIpv6 ?? SourcePrefixListId ?? SourceSecurityGroupId,
  }));
}

describe("API security group", () => {
  it("allows only 443 from the CloudFront origin-facing prefix list and 80 from anywhere", () => {
    expect(apiIngress()).toEqual(
      expect.arrayContaining([
        { IpProtocol: "tcp", FromPort: 443, ToPort: 443, source: CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST },
        { IpProtocol: "tcp", FromPort: 80, ToPort: 80, source: "0.0.0.0/0" },
      ]),
    );
    expect(apiIngress()).toHaveLength(2);
  });

  it("has no SSH port", () => {
    const ssh = apiIngress().filter(
      (r) => r.IpProtocol === "-1" || ((r.FromPort as number) <= 22 && (r.ToPort as number) >= 22),
    );
    expect(ssh).toEqual([]);
  });
});

describe("API instance", () => {
  it("requires IMDSv2, encrypts its volume and has no key pair", () => {
    app.hasResourceProperties("AWS::EC2::Instance", {
      KeyName: Match.absent(),
      BlockDeviceMappings: [{ Ebs: Match.objectLike({ Encrypted: true, VolumeType: "gp3" }) }],
    });
    app.hasResourceProperties("AWS::EC2::Instance", {
      // Hop limit 2 lets containers reach IMDSv2 through Docker's bridge.
      MetadataOptions: Match.objectLike({ HttpTokens: "required", HttpPutResponseHopLimit: 2 }),
    });
  });

  it("has an Elastic IP associated", () => {
    const [instanceId] = Object.keys(app.findResources("AWS::EC2::Instance"));
    app.hasResourceProperties("AWS::EC2::EIPAssociation", {
      InstanceId: { Ref: instanceId },
      AllocationId: Match.anyValue(),
    });
  });

  it("recovers itself when its system status check fails", () => {
    app.hasResourceProperties("AWS::CloudWatch::Alarm", {
      MetricName: "StatusCheckFailed_System",
      AlarmActions: [{ "Fn::Join": ["", Match.arrayWith([Match.stringLikeRegexp(":automate:.*:ec2:recover$")])] }],
    });
  });

  it("is patched weekly with reboot if needed", () => {
    app.hasResourceProperties("AWS::SSM::MaintenanceWindow", { Schedule: Match.stringLikeRegexp("SUN") });
    app.hasResourceProperties("AWS::SSM::MaintenanceWindowTask", {
      TaskArn: "AWS-RunPatchBaseline",
      TaskInvocationParameters: {
        MaintenanceWindowRunCommandParameters: {
          Parameters: { Operation: ["Install"], RebootOption: ["RebootIfNeeded"] },
        },
      },
    });
  });
});
