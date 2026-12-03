import { describe, expect, it } from "vitest";
import { MIN_VERSION_PARAMETERS, SECURE_PARAMETERS, SSM_PREFIX } from "../src/settings.ts";
import { instanceRoleId, settings, synth } from "./stacks.ts";

const { app } = synth();

describe("instance role", () => {
  const roleId = instanceRoleId(app);
  const role = app.findResources("AWS::IAM::Role")[roleId]!;
  const statements = Object.values(app.findResources("AWS::IAM::Policy"))
    .filter((p) => JSON.stringify(p.Properties.Roles).includes(roleId))
    .flatMap((p) => p.Properties.PolicyDocument.Statement as Record<string, unknown>[]);
  const actionsOf = (s: Record<string, unknown>) => [s.Action].flat() as string[];
  const isStar = (resource: unknown) => resource === "*" || (Array.isArray(resource) && resource.includes("*"));

  it("has only the managed policy Session Manager requires", () => {
    // AmazonSSMManagedInstanceCore is AWS's minimum for Session Manager, Run
    // Command and Patch Manager; its wide SSM reads are denied below.
    expect(role.Properties.ManagedPolicyArns).toHaveLength(1);
    expect(JSON.stringify(role.Properties.ManagedPolicyArns)).toContain(
      ':iam::aws:policy/AmazonSSMManagedInstanceCore"',
    );
  });

  it("grants ECR, SSM, Secrets Manager and SES actions only on specific resources", () => {
    // ecr:GetAuthorizationToken has no resource-level permissions.
    const starred = statements
      .filter((s) => s.Effect === "Allow" && isStar(s.Resource))
      .flatMap(actionsOf)
      .filter((a) => ["ecr", "ssm", "secretsmanager", "ses"].includes(a.split(":")[0]!))
      .filter((a) => a !== "ecr:GetAuthorizationToken");
    expect(statements.length).toBeGreaterThan(0);
    expect(starred).toEqual([]);
  });

  it("sends to any verified identity, as the SES sandbox requires, but only from the app's address", () => {
    const sandbox = statements.find(
      (s) => s.Effect === "Allow" && actionsOf(s).includes("ses:SendEmail") && s.Condition !== undefined,
    );
    expect(JSON.stringify(sandbox?.Resource)).toContain(":identity/*");
    expect(sandbox?.Condition).toEqual({
      StringEquals: { "ses:FromAddress": `no-reply@${settings.hostedZoneName}` },
    });
  });

  it("reads exactly the hand-made parameters, by name", () => {
    const allow = statements.find((s) => s.Effect === "Allow" && actionsOf(s).includes("ssm:GetParameter"))!;
    const names = JSON.stringify(allow.Resource);
    for (const name of [...SECURE_PARAMETERS, ...MIN_VERSION_PARAMETERS]) {
      expect(names).toContain(`:parameter${SSM_PREFIX}/${name}"`);
    }
    expect(names).not.toContain("*");
  });

  it("cannot read any other SSM parameter, despite the Session Manager managed policy", () => {
    const deny = statements.find(
      (s) => s.Effect === "Deny" && actionsOf(s).includes("ssm:GetParameter") && s.NotResource,
    );
    expect(deny).toBeDefined();
    expect(actionsOf(deny!)).toEqual(
      expect.arrayContaining(["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]),
    );
    const allow = statements.find((s) => s.Effect === "Allow" && actionsOf(s).includes("ssm:GetParameter"))!;
    expect(deny!.NotResource).toEqual(allow.Resource);
  });
});
