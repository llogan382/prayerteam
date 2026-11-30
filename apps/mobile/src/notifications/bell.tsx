import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useUnreadCount } from "./use-notifications";

// The bell in the main navigation (#22), with the unread count.
export function Bell() {
  const count = useUnreadCount();
  return (
    <Pressable
      testID="feed-notifications"
      accessibilityRole="link"
      accessibilityLabel={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      onPress={() => router.push("/notifications")}
      style={styles.bell}
    >
      <Text style={styles.icon}>🔔</Text>
      {count > 0 ? (
        <View style={styles.badge}>
          <Text testID="notifications-unread-count" style={styles.badgeText}>
            {count > 99 ? "99+" : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { flexDirection: "row", alignItems: "center" },
  icon: { fontSize: 18 },
  badge: {
    marginLeft: 2,
    minWidth: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: "#dc2626",
    alignItems: "center",
  },
  badgeText: { fontSize: 11, fontWeight: "700", color: "white" },
});
