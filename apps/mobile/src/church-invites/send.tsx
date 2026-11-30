import { NewEmailInvite, type Problem } from "@prayerteam/domain";
import { useState } from "react";
import { api } from "../api";
import { Field } from "../fields";
import { inviteMessage } from "../invite/messages";
import { Button, Notice } from "../ui";

const invalidEmail = "Enter a valid email address.";

const sendMessages: Record<string, string> = {
  already_a_member: "That person is already a Member of your Church.",
  rejoin_barred: "That address was removed from your Church. Lift the bar under Members to invite them again.",
  invite_already_pending: "That address already has a pending invite. Resend it from the list below.",
  invite_limit_reached: "You've sent as many invites as you can today. Try again tomorrow.",
  validation_failed: invalidEmail,
};

// Invite someone by email (#43). The answer never says whether the address
// has an Account elsewhere.
export function SendInvite({ onSent }: { onSent: () => void }) {
  const send = api.query.useMutation("post", "/api/church/email-invites");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ tone: "error" | "success"; text: string }>();

  async function submit() {
    if (!NewEmailInvite.safeParse({ email: email.trim() }).success)
      return setResult({ tone: "error", text: invalidEmail });
    try {
      await send.mutateAsync({ body: { email: email.trim() } });
      setResult({ tone: "success", text: `Invite sent to ${email.trim()}.` });
      setEmail("");
      onSent();
    } catch (error) {
      const { code } = error as Problem;
      setResult({ tone: "error", text: sendMessages[code] ?? inviteMessage(code) });
    }
  }

  return (
    <>
      <Field
        testID="invites-email"
        label="Email address"
        kind="email"
        value={email}
        onChangeText={setEmail}
        onSubmitEditing={() => void submit()}
      />
      {result ? (
        <Notice testID={`invites-send-${result.tone}`} tone={result.tone}>
          {result.text}
        </Notice>
      ) : null}
      <Button testID="invites-send" label="Send invite" busy={send.isPending} onPress={() => void submit()} />
    </>
  );
}
