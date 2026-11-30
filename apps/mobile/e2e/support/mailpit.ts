import { expect } from "@playwright/test";

// Mailpit's HTTP API, where the API's SMTP email lands (compose.yaml, CI).
const mailpitUrl = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";

interface Message {
  Subject: string;
  Text: string;
}

// The emails sent to `to`, oldest first, once exactly `count` have reached
// Mailpit.
async function emailsTo(to: string, count: number, what: string): Promise<Message[]> {
  let ids: string[] = [];
  await expect
    .poll(
      async () => {
        const search = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
        ids = ((await search.json()) as { messages: { ID: string }[] }).messages.map((message) => message.ID);
        return ids.length;
      },
      { message: `${count} ${what} email(s) to ${to} in Mailpit`, timeout: 15_000 },
    )
    .toBe(count);
  // Mailpit lists newest first.
  return Promise.all(
    ids.reverse().map(async (id) => (await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json()) as Message),
  );
}

function linkIn(message: Message, pattern: RegExp, to: string): string {
  const link = message.Text.match(pattern)?.[0];
  if (!link) throw new Error(`No link in the email to ${to}:\n${message.Text}`);
  return link;
}

// The link in the one reset email sent to `to`, once it reaches Mailpit.
export async function resetLinkSentTo(to: string): Promise<string> {
  const [message] = await emailsTo(to, 1, "reset");
  expect(message!.Subject).toBe("Reset your Prayer Team password");
  return linkIn(message!, /https?:\/\/\S+\/reset-password\?token=\S+/, to);
}

// The invite links in the emails sent to `to`, oldest first, once `count`
// have reached Mailpit (#43).
export async function inviteLinksSentTo(to: string, count = 1): Promise<string[]> {
  const messages = await emailsTo(to, count, "invite");
  return messages.map((message) => linkIn(message, /https?:\/\/\S+\/invite\/[\w-]+/, to));
}
