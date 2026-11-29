// Invite tokens (#43): 32 random bytes, base64url, so 43 characters. Only
// their SHA-256 is stored.
import { createHash, randomBytes } from "node:crypto";

export function mintToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
