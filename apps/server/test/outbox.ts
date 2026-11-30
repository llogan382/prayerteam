import type { App } from "../src/app.ts";
import type { Email, EmailSender } from "../src/email.ts";

// The recording email sender (#32): keeps every email an app sent, so a
// test can read what reached the inbox.
type RecordingEmailSender = EmailSender & { outbox: Email[] };
const senders = new WeakMap<App, EmailSender>();

export function recordingEmailSender(): RecordingEmailSender {
  const outbox: Email[] = [];
  return {
    outbox,
    send(email) {
      outbox.push(email);
      return Promise.resolve();
    },
  };
}

export function rememberSender(app: App, sender: EmailSender): void {
  senders.set(app, sender);
}

// Every email the app has sent so far, oldest first.
export function sentEmails(app: App): Email[] {
  const sender = senders.get(app);
  if (!sender || !("outbox" in sender)) throw new Error("This app was not built with a recording email sender");
  return (sender as RecordingEmailSender).outbox;
}
