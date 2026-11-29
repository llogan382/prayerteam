import type { Stack } from "aws-cdk-lib";
import type * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from "aws-cdk-lib/aws-ssm";
import { PATCH_GROUP } from "./parts.ts";

// Weekly OS patching, rebooting if a patch needs it.
export function patching(stack: Stack, instance: ec2.Instance): void {
  new ssm.CfnPatchBaseline(stack, "PatchBaseline", {
    name: "prayerteam-al2023",
    operatingSystem: "AMAZON_LINUX_2023",
    patchGroups: [PATCH_GROUP],
    approvalRules: {
      patchRules: [
        {
          approveAfterDays: 3,
          patchFilterGroup: {
            patchFilters: [
              { key: "CLASSIFICATION", values: ["Security", "Bugfix"] },
              { key: "SEVERITY", values: ["Critical", "Important", "Medium", "Low", "None"] },
            ],
          },
        },
      ],
    },
  });
  const patchWindow = new ssm.CfnMaintenanceWindow(stack, "PatchWindow", {
    name: "prayerteam-weekly-patch",
    // Sunday 09:00 UTC: night-time in the Americas, after the RDS window.
    schedule: "cron(0 9 ? * SUN *)",
    scheduleTimezone: "UTC",
    duration: 2,
    cutoff: 1,
    allowUnassociatedTargets: false,
  });
  const windowTarget = new ssm.CfnMaintenanceWindowTarget(stack, "PatchWindowTarget", {
    windowId: patchWindow.ref,
    resourceType: "INSTANCE",
    targets: [{ key: "InstanceIds", values: [instance.instanceId] }],
  });
  new ssm.CfnMaintenanceWindowTask(stack, "PatchTask", {
    windowId: patchWindow.ref,
    taskArn: "AWS-RunPatchBaseline",
    taskType: "RUN_COMMAND",
    priority: 1,
    maxConcurrency: "1",
    maxErrors: "1",
    targets: [{ key: "WindowTargetIds", values: [windowTarget.ref] }],
    taskInvocationParameters: {
      maintenanceWindowRunCommandParameters: {
        parameters: { Operation: ["Install"], RebootOption: ["RebootIfNeeded"] },
      },
    },
  });
}
