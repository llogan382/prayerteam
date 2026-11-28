// Sending email (#32): one interface, chosen in the app factory's config.
// Production sends through SES (ADR 0005), local dev and Playwright through
// SMTP to Mailpit, and Vitest records what was sent (test/app.ts).
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createTransport } from "nodemailer";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSender {
  send(email: Email): Promise<void>;
}

// SMTP with no auth or TLS: Mailpit in Compose (localhost:1025), which
// catches everything and shows it at http://localhost:8025.
export function smtpEmailSender(config: { host: string; port: number; from: string }): EmailSender {
  const transport = createTransport({ host: config.host, port: config.port, secure: false });
  return {
    async send(email) {
      await transport.sendMail({ from: config.from, ...email });
    },
  };
}

// Amazon SES, with the instance role's credentials (ADR 0005). `from` must
// be an address on a verified SES identity.
export function sesEmailSender(config: { region: string; from: string }): EmailSender {
  const ses = new SESv2Client({ region: config.region });
  return {
    async send(email) {
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: config.from,
          Destination: { ToAddresses: [email.to] },
          Content: {
            Simple: {
              Subject: { Data: email.subject, Charset: "UTF-8" },
              Body: { Text: { Data: email.text, Charset: "UTF-8" }, Html: { Data: email.html, Charset: "UTF-8" } },
            },
          },
        }),
      );
    },
  };
}

// For instances that must never send email: the OpenAPI generator, the
// seed, and test processes that only sign in.
export const noEmailSender: EmailSender = {
  async send() {
    throw new Error("This instance cannot send email");
  },
};
