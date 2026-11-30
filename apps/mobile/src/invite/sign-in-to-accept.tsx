import type { EmailInviteView } from "@prayerteam/domain";
import { useState } from "react";
import { commonFailureMessage } from "../auth-failure";
import { usePasswordSignIn } from "../use-password-sign-in";
import { Field } from "../fields";
import { Body, Button, Notice, TextLink } from "../ui";

// The address already has an Account: sign in here, with the email fixed,
// and the page then offers to join (#43).
export function SignInToAccept({ invite }: { invite: EmailInviteView }) {
  const [password, setPassword] = useState("");
  const { failure, busy, signIn: signInWith } = usePasswordSignIn();
  const signIn = () => signInWith(invite.email, password);

  const message =
    failure &&
    (failure.status === 400 || failure.status === 401 ? "The password is incorrect." : commonFailureMessage(failure));
  return (
    <>
      <Body testID="invite-sign-in-prompt">You already have an Account. Sign in to accept.</Body>
      <Body testID="invite-email">Email: {invite.email}</Body>
      <Field
        testID="invite-sign-in-password"
        label="Password"
        kind="current-password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => void signIn()}
      />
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
