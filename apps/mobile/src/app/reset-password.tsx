import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { type AuthFailure, attempt, commonFailureMessage, newPasswordProblem } from "../auth-failure";
import { authClient } from "../auth";
import { signOut } from "../session";
import { Field } from "../fields";
import { Body, Button, Notice, Screen, TextLink, Title } from "../ui";

// Reached from the reset email's link, /reset-password?token=…, which the
// API always points at the web app (#32). It's a route in the one Expo app,
// so it exists on native too, but email links open it on the web.
export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string>();
  const [expired, setExpired] = useState(!token);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function reset() {
    const tooShort = newPasswordProblem(password);
    if (tooShort || !token) return setProblem(tooShort);
    setBusy(true);
    const failure: AuthFailure | undefined = await attempt(() =>
      authClient.resetPassword({ token, newPassword: password }),
    );
    setBusy(false);
    if (failure?.code === "INVALID_TOKEN") return setExpired(true);
    if (failure) return setProblem(commonFailureMessage(failure));
    // The reset signed out every device, this browser too if it was signed in.
    await signOut();
    setDone(true);
  }

  if (expired) {
    return (
      <Screen testID="reset-password-expired">
        <Title>This link has expired</Title>
        <Body>Reset links work once, for an hour. Ask for a new one and use it from the newest email.</Body>
        <TextLink testID="reset-password-ask-again" href="/forgot-password">
          Send a new link
        </TextLink>
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen testID="reset-password-done">
        <Title>Password changed</Title>
        <Notice testID="reset-password-done-message" tone="success">
          Your password is changed, and every device is signed out. Sign in with your new password.
        </Notice>
        <TextLink testID="reset-password-sign-in" href="/sign-in">
          Sign in
        </TextLink>
      </Screen>
    );
  }

  return (
    <Screen testID="reset-password">
      <Title>Choose a new password</Title>
      <Field
        testID="reset-password-new"
        label="New password"
        kind="new-password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => void reset()}
      />
      {problem ? (
        <Notice testID="reset-password-error" tone="error">
          {problem}
        </Notice>
      ) : null}
      <Button testID="reset-password-submit" label="Change password" busy={busy} onPress={() => void reset()} />
    </Screen>
  );
}
