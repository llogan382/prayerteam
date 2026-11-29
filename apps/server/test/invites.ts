import { normaliseEmail } from "@prayerteam/domain";
import type { Email } from "../src/email.ts";
import type { App } from "../src/app.ts";
import { drainJobs, sentEmails } from "./app.ts";
import type { Client } from "./members.ts";

// The one /invite/<token> link in an invite email, as a person would
// follow it, and its token.
export function inviteLink(email: Email): { link: string; token: string } {
  const links = email.text.match(/https?:\/\/\S+\/invite\/[\w-]+/g) ?? [];
  if (links.length !== 1) throw new Error(`Expected one invite link, found ${links.length}`);
  const link = links[0]!;
  return { link, token: link.slice(link.lastIndexOf("/") + 1) };
}

// Sends an invite as `admin`, runs the email job and returns the token
// from the email that went out.
export async function sendInvite(app: App, admin: Client, email: string): Promise<string> {
  const response = await admin.post("/api/church/email-invites", { email });
  if (response.statusCode !== 201) throw new Error(`Send failed: ${response.statusCode} ${response.body}`);
  return await newestToken(app, email);
}

// Runs queued jobs and returns the token in the newest email to `email`.
export async function newestToken(app: App, email: string): Promise<string> {
  await drainJobs(app);
  const to = sentEmails(app).filter((sent) => sent.to === normaliseEmail(email));
  if (to.length === 0) throw new Error(`No email to ${email}`);
  return inviteLink(to.at(-1)!).token;
}

// The public view of an invite, signed out.
export function viewInvite(app: App, token: string) {
  return app.inject({ method: "GET", url: `/api/email-invites/by-token/${token}` });
}
