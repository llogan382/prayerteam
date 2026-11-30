import { productName } from "@prayerteam/domain";
import { useState } from "react";
import { authClient } from "../auth";
import { type AuthFailure, commonFailureMessage } from "../auth-failure";
import { DeleteAccountForm } from "../delete-account/form";
import { Field } from "../fields";
import { usePasswordSignIn } from "../use-password-sign-in";
import { Body, Button, Notice, Screen, TextLink, Title } from "../ui";

// Delete my Account (#23), open to everyone: Settings links here, and it is
// the public web page the app stores ask for, for someone who no longer
// has the app. Signed out, it asks them to sign in first.
export default function DeleteAccount() {
  const session = authClient.useSession();
  const [deleted, setDeleted] = useState(false);

  if (deleted) {
    return (
      <Screen testID="delete-account-done">
        <Title>Your Account is deleted</Title>
        <Body>
          You're signed out everywhere. To use {productName} again, you'll need a new invitation from a Church.
        </Body>
      </Screen>
    );
  }
  return (
    <Screen testID="delete-account">
      <Title>Delete Account</Title>
      {session.data ? (
        <>
          <DeleteAccountForm onDeleted={() => setDeleted(true)} />
          <TextLink testID="delete-account-settings" back href="/settings">
            Back to Settings
          </TextLink>
        </>
      ) : session.isPending ? null : (
        <SignInFirst />
      )}
    </Screen>
  );
}

// The same message for a wrong password and an unknown email (#32).
function failureMessage(failure: AuthFailure): string {
  if (failure.status === 400 || failure.status === 401) return "The email or password is incorrect.";
  return commonFailureMessage(failure);
}

function SignInFirst() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { failure, busy, signIn } = usePasswordSignIn();
  return (
    <>
      <Body testID="delete-account-sign-in-first">Sign in to delete your {productName} Account.</Body>
      <Field testID="delete-account-sign-in-email" label="Email" kind="email" value={email} onChangeText={setEmail} />
      <Field
        testID="delete-account-sign-in-password"
        label="Password"
        kind="current-password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => void signIn(email, password)}
      />
      {failure ? (
        <Notice testID="delete-account-sign-in-error" tone="error">
          {failureMessage(failure)}
        </Notice>
      ) : null}
      <Button
        testID="delete-account-sign-in-submit"
        label="Sign in"
        busy={busy}
        onPress={() => void signIn(email, password)}
      />
    </>
  );
}
