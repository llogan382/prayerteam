# One EC2 server with in-process jobs, not Lambda or Fargate

The API runs as a plain Fastify server on one EC2 `t4g.micro` instance (Amazon Linux 2023, Docker Compose). Caddy sits in front of it and terminates TLS with Let's Encrypt. The instance is in a public subnet with an Elastic IP. Port 443 accepts traffic only from CloudFront's IP list, and there is no SSH: shell access is through Session Manager.

Background jobs (notification fan-out, Expo receipt checks, auto-archive) run inside the same process on pg-boss, which keeps its queue in our RDS Postgres. CloudFront serves the web build from S3 and routes `/api/*` to the instance. Everything is defined in AWS CDK v2.

The owner wanted the cheapest start, about $28 a month. We chose a server over Lambda (~$24 a month) for three reasons:

- Fastify on EC2 is always warm, with no cold starts.
- It keeps one steady connection pool.
- Jobs need no SQS or EventBridge wiring, and the server behaves the same as local dev.

The cost is patching an OS. Fargate needs a load balancer (~$22 a month). Lightsail or self-hosted Postgres would make us responsible for the database.

## Considered Options

- **Lambda + Function URL + NAT instance**: rejected. Cheapest managed option, but it brings cold starts, a connection per concurrent invocation, and separate job plumbing.
- **Fargate + ALB**: rejected. The load balancer alone costs more than the server.
- **Lightsail VM with Postgres on the box**: rejected. Cheapest overall, but the database becomes self-managed, with only daily snapshot backups, for prayer data.
- **Private instance behind a CloudFront VPC origin**: rejected. Nothing is exposed to the internet, but it needs a NAT instance (~$7 a month) for outbound push and email.
- **SST v4 / Terraform for IaC**: rejected. SST's release pace dropped sharply in 2026. Terraform adds a second language and its own state bucket.

## Consequences

- There is a single point of failure. Deploys and patch reboots cause seconds to minutes of downtime. EC2 auto-recovery covers hardware faults.
- We own OS patching (Patch Manager, weekly), log shipping (CloudWatch agent, 14-day retention) and the Caddy and Docker setup.
- pg-boss's schema is applied by the deploy migration step (`migrate: false`), never at app start.
- Scaling out later means adding instances behind a load balancer, or moving the same container to Fargate. Both are infrastructure changes, not code changes.
