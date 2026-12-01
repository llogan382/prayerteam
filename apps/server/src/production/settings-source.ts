import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";

// Where production settings come from (#34): SSM Parameter Store and
// Secrets Manager. Tests pass a fake.
export interface SettingsSource {
  // The named parameters that exist, SecureStrings decrypted. Missing names
  // are left out; the caller decides which are required.
  parameters(names: readonly string[]): Promise<Map<string, string>>;
  // A secret's string value.
  secret(id: string): Promise<string>;
}

// GetParameters takes at most 10 names per call.
const parametersPerCall = 10;

// The real source, with the instance role's credentials (the SDK's default
// chain reads them from instance metadata).
export function awsSettingsSource(region: string): SettingsSource {
  const ssm = new SSMClient({ region });
  const secretsManager = new SecretsManagerClient({ region });
  return {
    async parameters(names) {
      const found = new Map<string, string>();
      for (let start = 0; start < names.length; start += parametersPerCall) {
        const output = await ssm.send(
          new GetParametersCommand({ Names: names.slice(start, start + parametersPerCall), WithDecryption: true }),
        );
        for (const parameter of output.Parameters ?? []) {
          if (parameter.Name && parameter.Value !== undefined) found.set(parameter.Name, parameter.Value);
        }
      }
      return found;
    },
    async secret(id) {
      const output = await secretsManager.send(new GetSecretValueCommand({ SecretId: id }));
      if (output.SecretString === undefined) throw new Error(`Secret ${id} has no string value`);
      return output.SecretString;
    },
  };
}
