import { useState } from "react";
import { type AuthFailure, attempt, commonFailureMessage, newPasswordProblem } from "../../auth-failure";
import { authClient } from "../../auth";
import { Field } from "../../fields";
import { Button, Notice, Screen, TextLink, Title } from "../../ui";

function failureMessage(failure: AuthFailure): string {
  if (failure.code === "INVALID_PASSWORD") return "Your current password is incorrect.";
  return commonFailureMessage(failure);
}

// Needs the current password, so someone holding an unlocked phone can't
// lock its owner out. The API signs out every other device and keeps this
// one signed in (#32).
export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function change() {
    const tooShort = newPasswordProblem(next);
    if (tooShort) return setProblem(tooShort);
    setBusy(true);
    const failure = await attempt(() =>
      authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }),
    );
    setBusy(false);
    setProblem(failure && failureMessage(failure));
    setDone(!failure);
    if (!failure) {
      setCurrent("");
      setNext("");
    }
  }

  return (
    <Screen testID="change-password">
      <Title>Change password</Title>
      <Field
        testID="change-password-current"
        label="Current password"
        kind="current-password"
        value={current}
        onChangeText={setCurrent}
      />
      <Field
        testID="change-password-new"
        label="New password"
        kind="new-password"
        value={next}
        onChangeText={setNext}
        onSubmitEditing={() => void change()}
      />
      {problem ? (
        <Notice testID="change-password-error" tone="error">
          {problem}
        </Notice>
      ) : null}
      {done ? (
        <Notice testID="change-password-done" tone="success">
          Password changed. Your other devices are signed out; this one stays signed in.
        </Notice>
      ) : null}
      <Button testID="change-password-submit" label="Change password" busy={busy} onPress={() => void change()} />
      <TextLink testID="change-password-settings" back href="/settings">
        Back to Settings
      </TextLink>
    </Screen>
  );
}
