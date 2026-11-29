import { RemovalPolicy, type Stack } from "aws-cdk-lib";
import type * as ec2 from "aws-cdk-lib/aws-ec2";
import * as rds from "aws-cdk-lib/aws-rds";

export const DB_NAME = "prayerteam";
const DB_USER = "prayerteam";

// RDS Postgres in the isolated subnets, created on `stack` so its logical
// IDs stay as they were. Retained if the stack is deleted.
export function database(stack: Stack, vpc: ec2.Vpc, securityGroup: ec2.SecurityGroup): rds.CfnDBInstance {
  const subnetGroup = new rds.CfnDBSubnetGroup(stack, "DatabaseSubnets", {
    dbSubnetGroupDescription: "Isolated subnets for RDS Postgres",
    subnetIds: vpc.isolatedSubnets.map((s) => s.subnetId),
  });

  // L1 because the L2 can't ask RDS to manage the master password: RDS
  // creates the Secrets Manager secret and rotates it, with no rotation
  // Lambda of ours and no password ever typed.
  const instance = new rds.CfnDBInstance(stack, "Database", {
    engine: "postgres",
    engineVersion: "18",
    dbInstanceClass: "db.t4g.micro",
    multiAz: false,
    allocatedStorage: "20",
    storageType: "gp3",
    storageEncrypted: true,
    publiclyAccessible: false,
    dbName: DB_NAME,
    masterUsername: DB_USER,
    manageMasterUserPassword: true,
    dbSubnetGroupName: subnetGroup.ref,
    vpcSecurityGroups: [securityGroup.securityGroupId],
    backupRetentionPeriod: 7,
    preferredBackupWindow: "06:00-06:30",
    preferredMaintenanceWindow: "sun:07:00-sun:07:30",
    autoMinorVersionUpgrade: true,
    deletionProtection: true,
    copyTagsToSnapshot: true,
  });
  instance.applyRemovalPolicy(RemovalPolicy.RETAIN);
  return instance;
}
