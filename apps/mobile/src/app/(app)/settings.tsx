import { useState } from "react";
import { api } from "../../api";
import { signOut } from "../../session";
import { BlockedMembers } from "../../settings/blocked-members";
import { LeaveChurch } from "../../settings/leave-church";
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
      <NotificationSettingsLink />
      <AdminLinks />
      <BlockedMembers />
      <LeaveChurch />
      <TextLink testID="settings-delete-account" href="/delete-account">
        Delete Account
      </TextLink>
      {failed ? (
        <Notice testID="settings-sign-out-error" tone="error">
          Couldn't sign out. Check your connection and try again.
        </Notice>
      ) : null}
      {/* This device only; other devices stay signed in (#32). */}
      <Button testID="settings-sign-out" label="Sign out" busy={busy} onPress={() => void signOutHere()} />
      <TextLink testID="settings-home" back href="/">
        Back to Home
      </TextLink>
    </Screen>
  );
}

// Notification settings belong to the Member (#22).
function NotificationSettingsLink() {
  const me = api.query.useQuery("get", "/api/me");
  if (!me.data?.member) return null;
  return (
    <TextLink testID="settings-notifications" href="/notification-settings">
      Notifications
    </TextLink>
  );
}

// Church Admins invite people by email (#43), manage Members (#23) and
// set how long Archived Prayer Requests are kept (#35).
function AdminLinks() {
  const me = api.query.useQuery("get", "/api/me");
  if (!me.data?.member?.isChurchAdmin) return null;
  return (
    <>
      <TextLink testID="settings-invites" href="/invites">
        Invite by email
      </TextLink>
      <TextLink testID="settings-members" href="/members">
        Members
      </TextLink>
      <TextLink testID="settings-church" href="/church-settings">
        Church settings
      </TextLink>
    </>
  );
}
