// The password reset email (#32).
import type { Email } from "../email.ts";

// The web app's reset page (apps/mobile), carrying Better Auth's token. The
// link always opens on the web, whichever device the email is read on.
export function resetPasswordLink(baseUrl: string, token: string): string {
  const link = new URL("/reset-password", baseUrl);
  link.searchParams.set("token", token);
  return link.href;
}

// Plain wording with one link, and nothing about the Church or its Prayer
// Requests (#32).
export function passwordResetEmail(to: string, link: string): Email {
  const lines = [
    "Someone asked to reset the password for your Prayer Team Account.",
    "To choose a new password, open this link within the next hour. It works once:",
  ];
  const ignore = "If you didn't ask for this, you can ignore this email. Your password won't change.";
  return {
    to,
    subject: "Reset your Prayer Team password",
    text: [...lines, link, ignore].join("\n\n"),
    html: [...lines.map((line) => `<p>${line}</p>`), `<p><a href="${link}">${link}</a></p>`, `<p>${ignore}</p>`].join(
      "\n",
    ),
  };
}
