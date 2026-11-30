import { Pressable, StyleSheet, Text } from "react-native";
import type { RefreshListProps, RefreshProps } from "./refresh";

// The web variant of refresh.tsx: a Refresh row above the cards.
export function refreshProps({ refreshing, onRefresh }: RefreshProps): RefreshListProps {
  return {
    ListHeaderComponent: (
      <Pressable testID="feed-refresh" accessibilityRole="button" onPress={onRefresh} style={styles.refresh}>
        <Text style={styles.refreshText}>{refreshing ? "Refreshing…" : "↻ Refresh"}</Text>
      </Pressable>
    ),
  };
}

const styles = StyleSheet.create({
  refresh: { alignItems: "center", paddingVertical: 8 },
  refreshText: { fontSize: 12, color: "#a8a29e" },
});
