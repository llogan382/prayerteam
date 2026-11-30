// The invite email (#43): the Church, who invited them, one link and the
// expiry day in the Church's time zone. Nothing else from the Church.
import type { EmailInviteToSend } from "@prayerteam/db/system";
import type { Email } from "../email.ts";

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function inviteLink(baseUrl: string, token: string): string {
  return new URL(`/invite/${token}`, baseUrl).toString();
}

export function emailInviteEmail(invite: EmailInviteToSend, link: string): Email {
  const inviter = invite.inviterName ?? "Prayer Team";
  const role = invite.carriesChurchAdmin ? " as a Church Admin" : "";
  const expires = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: invite.churchTimeZone }).format(
    invite.expiresAt,
  );
  const lines = [
    `${inviter} has invited you to join ${invite.churchName} on Prayer Team${role}.`,
    ...(invite.carriesChurchAdmin ? [`Accepting makes you a Church Admin of ${invite.churchName}.`] : []),
    `This invite works until ${expires}.`,
  ];
  return {
    to: invite.email,
    subject: `You're invited to join ${invite.churchName} on Prayer Team${role}`,
    text: [...lines, "", `Accept the invite: ${link}`, "", "If you weren't expecting this, you can ignore it."].join(
      "\n",
    ),
    html: [
      ...lines.map((line) => `<p>${escapeHtml(line)}</p>`),
      `<p><a href="${escapeHtml(link)}">Accept the invite</a></p>`,
      "<p>If you weren't expecting this, you can ignore it.</p>",
    ].join("\n"),
  };
}
