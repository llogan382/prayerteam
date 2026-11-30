import type { PrayerRequest, PrayerRequestPrayers } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { askForPushAfterAction } from "../notifications/push";
import { refreshAll } from "../prayer";
import { Notice } from "../ui";
import { useCanWrite } from "./can-write";

// "Prayed by you, Ann and 3 more", counting people (#57). Blocked and
// Former members count but aren't named.
function prayedByLine({ people, prayedBy, viewerHasPrayed }: PrayerRequestPrayers): string {
  if (people === 0) return "No one has prayed yet.";
  const names = viewerHasPrayed ? ["you", ...prayedBy] : prayedBy;
  if (names.length === 0) return people === 1 ? "1 person prayed." : `${people} people prayed.`;
  const more = people - names.length;
  const listed = more > 0 ? [...names, `${more} more`] : names;
  const last = listed.pop() ?? "";
  return `Prayed by ${listed.length > 0 ? `${listed.join(", ")} and ${last}` : last}.`;
}

// The "I prayed" button, for Members of the Team who aren't the requester,
// while the request isn't Archived; and who prayed, for everyone.
export function Prayers({ request }: { request: PrayerRequest }) {
  const canWrite = useCanWrite(request);
  const pray = api.query.useMutation("post", "/api/prayer-requests/{id}/prayed-marks");
  const [failed, setFailed] = useState(false);
  const canPray = canWrite && !request.isRequester;
  function onPray() {
    setFailed(false);
    pray
      .mutateAsync({ params: { path: { id: request.id } } })
      .then(() => {
        askForPushAfterAction();
        return refreshAll();
      })
      .catch(() => setFailed(true));
  }
  return (
    <View style={styles.panel}>
      {canPray ? (
        <Pressable
          testID="prayer-request-pray"
          accessibilityRole="button"
          disabled={pray.isPending}
          onPress={onPray}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{request.prayers.viewerHasPrayed ? "🙏 Pray again" : "🙏 I prayed"}</Text>
        </Pressable>
      ) : null}
      <Text testID="prayer-request-prayed-by" style={styles.line}>
        {prayedByLine(request.prayers)}
      </Text>
      {failed ? (
        <Notice testID="prayer-request-pray-error" tone="error">
          Couldn't record your prayer. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginTop: 16, gap: 8 },
  button: { alignItems: "center", borderRadius: 12, backgroundColor: "#4f46e5", paddingVertical: 16 },
  buttonText: { fontSize: 18, fontWeight: "600", color: "white" },
  line: { fontSize: 14, color: "#57534e" },
});
