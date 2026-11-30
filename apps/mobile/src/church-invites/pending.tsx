import type { EmailInviteSummary, Problem } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { Body, Notice } from "../ui";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

// The Church's pending invites, from every Church Admin, with Resend and
// Cancel (#43). Expired ones stay, so they can be resent.
export function PendingInvites({ invites, onChange }: { invites: EmailInviteSummary[]; onChange: () => void }) {
  const resend = api.query.useMutation("post", "/api/church/email-invites/{inviteId}/resend");
  const cancel = api.query.useMutation("delete", "/api/church/email-invites/{inviteId}");
  const [failure, setFailure] = useState<string>();

  async function act(action: typeof resend | typeof cancel, inviteId: string) {
    try {
      await action.mutateAsync({ params: { path: { inviteId } } });
      setFailure(undefined);
      onChange();
    } catch (error) {
      const { code } = error as Problem;
      setFailure(
        code === "invite_limit_reached"
          ? "You've sent as many invites as you can today."
          : "Couldn't do that. Try again.",
      );
    }
  }

  if (invites.length === 0) return <Body testID="invites-none">No pending invites.</Body>;
  return (
    <View style={styles.list}>
      {invites.map((invite) => (
        <View key={invite.id} testID={`invite-row-${invite.email}`} style={styles.row}>
          <Text style={styles.email}>{invite.email}</Text>
          <Text style={styles.meta}>
            Sent {day(invite.sentAt)}
            {invite.sentBy ? ` by ${invite.sentBy.displayName}` : ""} ·{" "}
            {invite.isExpired ? "Expired" : `Expires ${day(invite.expiresAt)}`}
          </Text>
          <View style={styles.actions}>
            <Pressable
              testID={`invite-resend-${invite.email}`}
              accessibilityRole="button"
              onPress={() => void act(resend, invite.id)}
            >
              <Text style={styles.action}>Resend</Text>
            </Pressable>
            <Pressable
              testID={`invite-cancel-${invite.email}`}
              accessibilityRole="button"
              onPress={() => void act(cancel, invite.id)}
            >
              <Text style={styles.action}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {failure ? (
        <Notice testID="invites-action-error" tone="error">
          {failure}
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  row: { gap: 4, paddingVertical: 4 },
  email: { fontSize: 16, fontWeight: "600" },
  meta: { fontSize: 14, opacity: 0.7 },
  actions: { flexDirection: "row", gap: 16 },
  action: { fontSize: 15, color: "#2f5d8a" },
});
