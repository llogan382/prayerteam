import { useState } from "react";
import { signOut } from "../../auth";
import { Button, Notice, Screen, TextLink, Title } from "../../ui";

export default function Settings() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function signOutHere() {
    setBusy(true);
    // On success the session changes and the root layout shows sign-in.
    const signedOut = await signOut();
    setFailed(!signedOut);
    setBusy(false);
  }

  return (
    <Screen testID="settings">
      <Title>Settings</Title>
      <TextLink testID="settings-change-password" href="/change-password">
        Change password
      </TextLink>
      {failed ? (
        <Notice testID="settings-sign-out-error" tone="error">
          Couldn't sign out. Check your connection and try again.
        </Notice>
      ) : null}
      {/* This device only; other devices stay signed in (#32). */}
      <Button testID="settings-sign-out" label="Sign out" busy={busy} onPress={() => void signOutHere()} />
      <TextLink testID="settings-home" href="/">
        Back to Home
      </TextLink>
    </Screen>
  );
}
