import type { PrayerRequest } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { refreshAll } from "../prayer";

// Following (#22): whether the viewer is told of this request's Updates,
// Comments and Answered, and the control to change it. Unfollowing sticks:
// praying or Commenting again doesn't follow it again.
export function Follow({ request }: { request: PrayerRequest }) {
  const follow = api.query.useMutation("put", "/api/prayer-requests/{id}/following");
  const unfollow = api.query.useMutation("delete", "/api/prayer-requests/{id}/following");
  const [failed, setFailed] = useState(false);
  const busy = follow.isPending || unfollow.isPending;

  function toggle() {
    const change = request.isFollowing ? unfollow : follow;
    setFailed(false);
    change
      .mutateAsync({ params: { path: { id: request.id } } })
      .then(refreshAll)
      .catch(() => setFailed(true));
  }

  return (
    <View style={styles.row}>
      <Text testID="prayer-request-following" style={styles.status}>
        {request.isFollowing ? "You're following this request" : "You're not following this request"}
      </Text>
      <Pressable testID="prayer-request-follow" accessibilityRole="button" disabled={busy} onPress={toggle}>
        <Text style={styles.link}>{request.isFollowing ? "Unfollow" : "Follow"}</Text>
      </Pressable>
      {failed ? (
        <Text testID="prayer-request-follow-error" style={styles.error}>
          Couldn't change that. Try again.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  status: { fontSize: 12, color: "#78716c" },
  link: { fontSize: 12, color: "#4f46e5" },
  error: { fontSize: 12, color: "#dc2626" },
});
