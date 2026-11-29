import type { EmailInviteView } from "@prayerteam/domain";
import { useState } from "react";
import { type AuthFailure, attempt, commonFailureMessage } from "../auth-failure";
import { authClient } from "../auth";
import { Field } from "../fields";
import { Body, Button, Notice, TextLink } from "../ui";

// The address already has an Account: sign in here, with the email fixed,
// and the page then offers to join (#43).
export function SignInToAccept({ invite }: { invite: EmailInviteView }) {
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<AuthFailure>();
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    setFailure(await attempt(() => authClient.signIn.email({ email: invite.email, password })));
    setBusy(false);
  }

  const message = failure && (failure.status === 400 || failure.status === 401 ? "The password is incorrect." : commonFailureMessage(failure));
  return (
    <>
      <Body testID="invite-sign-in-prompt">You already have an Account. Sign in to accept.</Body>
      <Body testID="invite-email">Email: {invite.email}</Body>
      <Field testID="invite-sign-in-password" label="Password" kind="current-password" value={password} onChangeText={setPassword} onSubmitEditing={() => void signIn()} />
      {message ? (
        <Notice testID="invite-sign-in-error" tone="error">
          {message}
        </Notice>
      ) : null}
      <Button testID="invite-sign-in" label="Sign in" busy={busy} onPress={() => void signIn()} />
      <TextLink testID="invite-forgot-password" href="/forgot-password">
        Forgot password?
      </TextLink>
    </>
  );
}
