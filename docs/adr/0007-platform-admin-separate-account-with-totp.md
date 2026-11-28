# Platform Admin is a separate Account with an authenticator code required

The Platform Admin is its own Account, never a Member of any Church. The role is granted only by a one-off CLI script run against production over SSM; no API endpoint or screen can grant it. The admin screen is a web-only, role-gated `/platform` route group inside the one Expo app (ADR 0001), backed by `/api/platform/*` endpoints that check the role on the server. On iOS and Android, a Platform Admin Account sees only a "Platform administration is on the web" screen.

Unlike Members, who have no 2FA (ADR 0003), the Platform Admin must sign in with an authenticator-app (TOTP) code through Better Auth's built-in `twoFactor` plugin, and gets 12-hour sessions instead of 90 days. Recovery is by Better Auth backup codes or a 2FA reset through the same SSM script. There is no email recovery.

The Platform Admin sees Churches, their Church Admins and Member counts, and the content of Reports sent to them. They cannot browse Prayer Requests or sign in as a Member. Every Platform Admin action is written to an append-only audit log.

The owner chose this because one login controls every Church. Keeping it apart from their everyday Member Account, and adding a second factor to that login alone, limits the damage if it is lost or stolen without adding friction for Members.

## Considered Options

- **Platform Admin flag on the owner's Member Account**: rejected. The owner's everyday phone login would hold platform-wide power, and the Platform Admin would appear in a Church.
- **Separate web-only admin app (`apps/platform`)**: rejected. It would mean a second deploy and duplicated auth and client code for one user.
- **Password only, like Members**: rejected because of the blast radius. IP allow-listing was also rejected: it gets in the way when travelling, and the authenticator code already covers most of that risk.
- **Read access to all content**: rejected so the privacy policy can say truthfully that the operator sees only reported content.

## Consequences

- Better Auth config enables `twoFactor` but requires it only for the Platform Admin role. The session hook applies the shorter lifetime for that role.
- The Platform Admin gets no email or push. Reports that reach them appear only on the web admin screen and in the notification list, so they can wait unseen until the next login.
