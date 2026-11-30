import type { RejoinBar } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api } from "../api";
import { Body, Notice } from "../ui";
import { styles } from "./members";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

// Removed Members (#23): each barred email, with Lift bar. Lifting lets
// them be invited again, as a new Member; nothing they wrote comes back.
export function RemovedMembers({ bars, onChange }: { bars: RejoinBar[]; onChange: () => void }) {
  const lift = api.query.useMutation("delete", "/api/church/rejoin-bars/{barId}");
  const [failed, setFailed] = useState(false);

  async function liftBar(barId: string) {
    try {
      await lift.mutateAsync({ params: { path: { barId } } });
      setFailed(false);
      onChange();
    } catch {
      setFailed(true);
    }
  }

  if (bars.length === 0) return <Body testID="removed-none">Nobody has been removed.</Body>;
  return (
    <View style={styles.list}>
      {bars.map((bar) => (
        <View key={bar.id} testID={`removed-${bar.email}`} style={styles.row}>
          <Text style={styles.name}>
            {bar.email}
            <Text style={styles.role}>
              {" "}
              · Removed {day(bar.removedAt)} by{" "}
              {bar.removedBy.kind === "member" ? bar.removedBy.displayName : "Former member"}
            </Text>
          </Text>
          <Pressable
            testID={`removed-lift-${bar.email}`}
            accessibilityRole="button"
            disabled={lift.isPending}
            onPress={() => void liftBar(bar.id)}
          >
            <Text style={styles.action}>Lift bar</Text>
          </Pressable>
        </View>
      ))}
      {failed ? (
        <Notice testID="removed-lift-error" tone="error">
          Couldn't lift the bar. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}
