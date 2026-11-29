import { expect } from "@playwright/test";

// Mailpit's HTTP API, where the API's SMTP email lands (compose.yaml, CI).
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";

// The link in the one reset email sent to `to`, once it reaches Mailpit.
export async function resetLinkSentTo(to: string): Promise<string> {
  let ids: string[] = [];
  await expect
    .poll(async () => {
      const search = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
      ids = ((await search.json()) as { messages: { ID: string }[] }).messages.map((message) => message.ID);
      return ids.length;
    }, { message: `a reset email to ${to} in Mailpit` })
    .toBe(1);
  const message = (await (await fetch(`${mailpitUrl}/api/v1/message/${ids[0]}`)).json()) as { Subject: string; Text: string };
  expect(message.Subject).toBe("Reset your Prayer Team password");
  const link = message.Text.match(/https?:\/\/\S+\/reset-password\?token=\S+/)?.[0];
  if (!link) throw new Error(`No reset link in the email to ${to}:\n${message.Text}`);
  return link;
}

// The invite links in the emails sent to `to`, oldest first, once `count`
// have reached Mailpit (#43).
export async function inviteLinksSentTo(to: string, count = 1): Promise<string[]> {
  let ids: string[] = [];
  await expect
    .poll(async () => {
      const search = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
      ids = ((await search.json()) as { messages: { ID: string }[] }).messages.map((message) => message.ID);
      return ids.length;
    }, { message: `${count} invite email(s) to ${to} in Mailpit`, timeout: 15_000 })
    .toBe(count);
  const links: string[] = [];
  // Mailpit lists newest first.
  for (const id of ids.reverse()) {
    const message = (await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json()) as { Text: string };
    const link = message.Text.match(/https?:\/\/\S+\/invite\/[\w-]+/)?.[0];
    if (!link) throw new Error(`No invite link in the email to ${to}:\n${message.Text}`);
    links.push(link);
  }
  return links;
}
