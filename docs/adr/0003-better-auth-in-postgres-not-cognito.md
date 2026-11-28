# Better Auth in our own Postgres, not Cognito

Email and password auth runs on Better Auth inside the Fastify API. Users, sessions and rate-limit counters live in the same Postgres as Church, Team and Member, and auth emails go out through SES. We hosted on AWS but did not use Cognito. Cognito would have kept login data outside Postgres, which means syncing its users with Members. It also issues JWTs that can't be revoked instantly when a Member is removed, and it can't export password hashes if we leave. Better Auth is free, self-hosted, and has an official Expo plugin.

## Considered Options

- **Cognito**: rejected. A second user store to keep in sync, no instant revocation, customisation through Lambda triggers, it needs SES anyway, and we'd be locked in by hashes we can't export.
- **Hand-rolled** (argon2 + session table): rejected. Every security-sensitive detail would be ours to get right, for no gain over a maintained library.

## Consequences

- Sessions are database rows (90-day sliding expiry), so we can revoke them on removal, account deletion, password change and reset. On the web the session is an `httpOnly` cookie, which needs the API served under `/api` on the web app's own domain. Native apps keep the token in secure storage.
- There is no email verification step and no 2FA. The owner chose simplicity. An Email Invite proves the invited address, but an account created from an Invite Link has an unproven email, so a mistyped address can't receive password resets. Changing email is deferred for the same reason.
- Better Auth's own endpoints, under `/api/auth/*`, stay outside the committed `openapi.json` and keep Better Auth's error shape, not problem+json. The app calls them through Better Auth's client (with the Expo plugin on native). This is a deliberate exception to ADR 0002: re-wrapping a security library's endpoints adds risk for no user benefit. Our own endpoints, including `/api/me`, stay fully within ADR 0002. The app-version check still applies to the auth routes.
