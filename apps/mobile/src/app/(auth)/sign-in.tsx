import { productName, productTagline } from "@prayerteam/domain";
import { useState } from "react";
import { api } from "../../api";
import { type AuthFailure, attempt, commonFailureMessage } from "../../auth-failure";
import { authClient } from "../../auth";
import { useSignedOutNotice } from "../../session";
import { Field } from "../../fields";
import { Body, Button, Notice, Screen, TextLink, Title } from "../../ui";

// One message for a wrong password and an unknown email, so the form can't
// tell anyone who has an Account (#32).
function failureMessage(failure: AuthFailure): string {
  if (failure.status === 400 || failure.status === 401) return "The email or password is incorrect.";
  return commonFailureMessage(failure);
}

export default function SignIn() {
  // Asked on arrival, so an outdated native app learns it must update
  // before anyone types a password (ADR 0002).
  const meta = api.query.useQuery("get", "/api/meta");
  const signedOut = useSignedOutNotice();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<AuthFailure>();
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    // On success the session changes and the root layout shows Home.
    setFailure(await attempt(() => authClient.signIn.email({ email, password })));
    setBusy(false);
  }

  return (
    <Screen testID="sign-in">
      <Title testID="sign-in-app-name">{meta.data?.name ?? productName}</Title>
      <Body testID="sign-in-tagline">{productTagline}</Body>
      {meta.isError ? (
        <Notice testID="sign-in-unreachable" tone="error">
          Couldn't reach {productName}. Check your connection and try again.
        </Notice>
      ) : null}
      {signedOut ? (
        <Notice testID="signed-out-notice" tone="error">
          You've been signed out. Sign in again to continue.
        </Notice>
      ) : null}
      <Field testID="sign-in-email" label="Email" kind="email" value={email} onChangeText={setEmail} />
      <Field
        testID="sign-in-password"
        label="Password"
        kind="current-password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => void signIn()}
      />
      {failure ? (
        <Notice testID="sign-in-error" tone="error">
          {failureMessage(failure)}
        </Notice>
      ) : null}
      <Button testID="sign-in-submit" label="Sign in" busy={busy} onPress={() => void signIn()} />
      <TextLink testID="sign-in-forgot-password" href="/forgot-password">
        Forgot password?
      </TextLink>
      <Body testID="sign-in-invitation">
        New to {productName}? You join through an invitation from your Church.
      </Body>
    </Screen>
  );
}
