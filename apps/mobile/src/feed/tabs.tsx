import { type PrayerRequestState, prayerRequestStates } from "@prayerteam/domain";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { tabLabels } from "../prayer";

// The Active / Answered / Archived tabs, each with its count.
export function FeedTabs({ teamId, tab }: { teamId: string; tab: PrayerRequestState }) {
  const counts = api.query.useQuery("get", "/api/teams/{teamId}/prayer-request-counts", {
    params: { path: { teamId } },
  });
  return (
    <View style={styles.tabs}>
      {prayerRequestStates.map((t) => (
        <Pressable
          key={t}
          testID={`tab-${t}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: t === tab }}
          onPress={() => router.setParams({ tab: t })}
          style={[styles.tab, t === tab && styles.selectedTab]}
        >
          <Text style={t === tab ? styles.selectedTabText : styles.tabText}>
            {tabLabels[t]}
            {counts.data ? ` (${counts.data[t]})` : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { marginTop: 8, flexDirection: "row", borderRadius: 8, backgroundColor: "#f5f5f4", padding: 4 },
  tab: { flex: 1, alignItems: "center", borderRadius: 6, paddingVertical: 6 },
  selectedTab: { backgroundColor: "white" },
  tabText: { color: "#78716c" },
  selectedTabText: { fontWeight: "600", color: "#1c1917" },
});
