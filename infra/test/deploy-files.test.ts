import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ORIGIN_SECRET_HEADER } from "../src/app/web.ts";
import { MIN_VERSION_PARAMETERS, SECURE_PARAMETERS, SSM_PREFIX, parameterName } from "../src/settings.ts";
import { onlyResource, settings, synth } from "./stacks.ts";

// The files in deploy/ repeat a few names from the stacks, because bash,
// YAML and the Caddyfile can't import them. These keep the copies in step.
const deployFile = (path: string) => readFileSync(new URL(`../../deploy/${path}`, import.meta.url), "utf8");

describe("deploy files", () => {
  it("Caddy requires the same origin header that CloudFront sends", () => {
    expect(deployFile("caddy/Caddyfile")).toContain(`header ${ORIGIN_SECRET_HEADER} {$ORIGIN_SECRET}`);
  });

  it("the first-deploy checklist lists every hand-made parameter", () => {
    const readme = deployFile("README.md");
    for (const name of [...SECURE_PARAMETERS, ...MIN_VERSION_PARAMETERS]) {
      expect(readme).toContain(`\`${parameterName(name)}\``);
    }
  });
});

describe("the deploy document", () => {
  // Synthesized once, outside the test's timeout, as in the other files.
  const { app } = synth();

  it("writes the settings the server reads from its environment in production", () => {
    const document = onlyResource(app, "AWS::SSM::Document") as {
      Content: { mainSteps: [{ inputs: { runCommand: unknown[] } }] };
    };
    const script = JSON.stringify(document.Content.mainSteps[0].inputs.runCommand);
    for (const line of [
      "NODE_ENV=production",
      `SSM_PREFIX=${SSM_PREFIX}`,
      `AUTH_BASE_URL=https://${settings.domain}`,
      `EMAIL_FROM=Prayer Team <no-reply@${settings.hostedZoneName}>`,
      // CloudFront, then Caddy (deploy/README.md).
      "TRUST_PROXY_HOPS=2",
    ]) {
      expect(script).toContain(line);
    }
  });
});
