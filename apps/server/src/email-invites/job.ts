// The send-email-invite job (#43): mints a fresh token, so the raw token
// never sits in the database or the queue, and only the newest email's link
// works. A retry mints another.
import { issueEmailInviteToken } from "@prayerteam/db/system";
import { z } from "zod";
import type { EmailSender } from "../email.ts";
import { defineJob } from "../jobs/define.ts";
import { emailInviteEmail, inviteLink } from "./email.ts";
import { hashToken, mintToken } from "./tokens.ts";

const EmailInviteJobPayload = z.object({ inviteId: z.uuid() });

export function sendEmailInviteJob(config: { email: EmailSender; baseUrl: string }) {
  return defineJob({
    name: "send-email-invite",
    payload: EmailInviteJobPayload,
    retryLimit: 5,
    retryDelaySeconds: 30,
    retryBackoff: true,
    async run({ inviteId }, { db, clock, log }) {
      const token = mintToken();
      const invite = await issueEmailInviteToken(db, inviteId, hashToken(token), new Date(clock.now()));
      if (!invite) {
        log.info("invite no longer pending; nothing sent");
        return;
      }
      await config.email.send(emailInviteEmail(invite, inviteLink(config.baseUrl, token)));
    },
  });
}
