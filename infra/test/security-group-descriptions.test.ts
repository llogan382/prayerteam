import { describe, expect, it } from "vitest";
import { synth } from "./stacks.ts";

// EC2 rejects other characters in VPC security group and rule descriptions at
// deploy time (an apostrophe failed the first deploy); synth doesn't check.
const ALLOWED = /^[a-zA-Z0-9. _\-:/()#,@[\]+=&;{}!$*]{0,255}$/;

type Rule = { Description?: unknown };

describe("security group descriptions", () => {
  const { data, app } = synth();

  it.each(Object.entries({ data, app }))("%s stack uses only characters EC2 accepts", (_, template) => {
    const descriptions: unknown[] = [];
    for (const group of Object.values(template.findResources("AWS::EC2::SecurityGroup"))) {
      const { GroupDescription, SecurityGroupIngress = [], SecurityGroupEgress = [] } = group.Properties;
      descriptions.push(
        GroupDescription,
        ...[...SecurityGroupIngress, ...SecurityGroupEgress].map((r: Rule) => r.Description),
      );
    }
    for (const type of ["AWS::EC2::SecurityGroupIngress", "AWS::EC2::SecurityGroupEgress"]) {
      for (const rule of Object.values(template.findResources(type))) descriptions.push(rule.Properties.Description);
    }
    const invalid = descriptions.filter((d) => typeof d === "string" && !ALLOWED.test(d));
    expect(invalid).toEqual([]);
  });
});
