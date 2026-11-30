import { useState } from "react";
import { type AuthFailure, attempt, commonFailureMessage } from "../../auth-failure";
import { authClient } from "../../auth";
import { Field } from "../../fields";
import { Body, Button, Notice, Screen, TextLink, Title } from "../../ui";

function failureMessage(failure: AuthFailure): string {
  if (failure.status === 400) return "Enter the email address you sign in with.";
  return commonFailureMessage(failure);
}

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [failure, setFailure] = useState<AuthFailure>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function requestReset() {
    setBusy(true);
    const result = await attempt(() => authClient.requestPasswordReset({ email }));
    setFailure(result);
    setSent(!result);
    setBusy(false);
  }

  return (
    <Screen testID="forgot-password">
      <Title>Reset your password</Title>
      {sent ? (
        // The same whether or not the email has an Account (#32).
        <Notice testID="forgot-password-sent" tone="success">
          If an Account uses that email, we've sent it a link to choose a new password. The link works for an hour.
        </Notice>
      ) : (
        <>
          <Body>Enter the email you sign in with, and we'll send you a link to choose a new password.</Body>
          <Field
            testID="forgot-password-email"
            label="Email"
            kind="email"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={() => void requestReset()}
          />
          {failure ? (
            <Notice testID="forgot-password-error" tone="error">
              {failureMessage(failure)}
            </Notice>
          ) : null}
          <Button
            testID="forgot-password-submit"
            label="Send reset link"
            busy={busy}
            onPress={() => void requestReset()}
          />
        </>
      )}
      <TextLink testID="forgot-password-sign-in" href="/sign-in">
        Back to sign in
      </TextLink>
    </Screen>
  );
}
