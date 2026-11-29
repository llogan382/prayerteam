import { Stack, type StackProps } from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import type * as ec2 from "aws-cdk-lib/aws-ec2";
import type * as rds from "aws-cdk-lib/aws-rds";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as ses from "aws-cdk-lib/aws-ses";
import type { Construct } from "constructs";
import { database } from "./data/database.ts";
import { network } from "./data/network.ts";
import { REGION, type Settings } from "./settings.ts";

export interface DataStackProps extends StackProps {
  settings: Settings;
}

// The long-lived part: network and database (./data), DNS zone, certificate
// and the SES identity. It changes rarely and holds the data, so it is
// termination protected and the database is retained.
export class DataStack extends Stack {
  readonly vpc: ec2.Vpc;
  readonly apiSecurityGroup: ec2.SecurityGroup;
  readonly database: rds.CfnDBInstance;
  readonly databaseSecretArn: string;
  readonly zone: route53.IHostedZone;
  readonly certificate: acm.Certificate;
  readonly emailIdentity: ses.EmailIdentity;

  // Named here instead of looked up from the account, so `cdk synth` needs
  // no AWS access (CI runs it with none) and never writes cdk.context.json.
  override get availabilityZones(): string[] {
    return [`${REGION}a`, `${REGION}b`];
  }

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, { ...props, terminationProtection: true });
    const { settings } = props;

    const { vpc, apiSecurityGroup, dbSecurityGroup } = network(this);
    this.vpc = vpc;
    this.apiSecurityGroup = apiSecurityGroup;
    this.database = database(this, vpc, dbSecurityGroup);
    this.databaseSecretArn = this.database.attrMasterUserSecretSecretArn;

    this.zone = route53.HostedZone.fromHostedZoneAttributes(this, "Zone", {
      hostedZoneId: settings.hostedZoneId,
      zoneName: settings.hostedZoneName,
    });

    // For CloudFront, so it must be in us-east-1 (the whole app is).
    this.certificate = new acm.Certificate(this, "WebCertificate", {
      domainName: settings.domain,
      validation: acm.CertificateValidation.fromDns(this.zone),
    });

    // Easy DKIM records go into the zone. Sandbox exit, DMARC and MAIL FROM
    // are manual or later work.
    this.emailIdentity = new ses.EmailIdentity(this, "EmailIdentity", {
      identity: ses.Identity.publicHostedZone(this.zone),
    });
  }
}
