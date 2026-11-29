import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../../api";
import { signOut } from "../../session";
import { refreshAll } from "../../prayer";
import { Body, Button, Notice, Screen, TextLink, Title } from "../../ui";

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
      <BlockedMembers />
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

// The Members this one has Blocked, each with Unblock (#33). Only for
// Members: an Account with no Church has no one to Block.
function BlockedMembers() {
  const me = api.query.useQuery("get", "/api/me");
  const member = me.data?.member != null;
  const blocks = api.query.useQuery("get", "/api/blocks", {}, { enabled: member });
  const unblock = api.query.useMutation("delete", "/api/blocks/{memberId}");
  const [failed, setFailed] = useState(false);
  if (!member) return null;

  async function unblockMember(memberId: string) {
    try {
      await unblock.mutateAsync({ params: { path: { memberId } } });
      setFailed(false);
      await refreshAll();
    } catch {
      setFailed(true);
    }
  }

  return (
    <View testID="settings-blocked" style={styles.section}>
      <Text style={styles.heading}>Blocked Members</Text>
      {blocks.data?.items.length === 0 ? <Body testID="settings-blocked-none">You haven't Blocked anyone.</Body> : null}
      {blocks.data?.items.map((blocked) => (
        <View key={blocked.id} testID={`blocked-${blocked.id}`} style={styles.row}>
          <Text style={styles.name}>{blocked.displayName}</Text>
          <Pressable
            testID={`unblock-${blocked.id}`}
            accessibilityRole="button"
            disabled={unblock.isPending}
            onPress={() => void unblockMember(blocked.id)}
          >
            <Text style={styles.unblock}>Unblock</Text>
          </Pressable>
        </View>
      ))}
      {failed ? (
        <Notice testID="settings-unblock-error" tone="error">
          Couldn't unblock. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { fontSize: 14, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  name: { fontSize: 16 },
  unblock: { fontSize: 16, color: "#2f5d8a" },
});
