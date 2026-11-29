import type { PrayerRequestState, Team } from "@prayerteam/domain";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FeedTabs } from "./tabs";

// The Team feed's header: the Church and Team names, Settings, the Team
// switcher and, once there is a Team, its tabs.
export function TeamHeader({
  churchName,
  teams,
  team,
  tab,
}: {
  churchName: string | undefined;
  teams: readonly Team[];
  team: Team | undefined;
  tab: PrayerRequestState;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <View>
          <Text testID="feed-church" style={styles.church}>
            {churchName}
          </Text>
          <Text testID="feed-team-name" style={styles.teamName}>
            {team?.name ?? "No Teams yet"}
          </Text>
        </View>
        <Pressable testID="feed-settings" accessibilityRole="link" onPress={() => router.push("/settings")}>
          <Text style={styles.link}>Settings</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.switcher}>
        {teams.map((t) => (
          <Pressable
            key={t.id}
            testID={`team-switcher-${t.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: t.id === team?.id }}
            onPress={() => router.setParams({ team: t.id, tab: "active" })}
            style={styles.switcherItem}
          >
            <Text style={t.id === team?.id ? styles.selectedTeam : styles.otherTeam}>{t.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {team ? <FeedTabs teamId={team.id} tab={tab} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: 1, borderColor: "#e7e5e4", backgroundColor: "white", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  church: { fontSize: 12, color: "#a8a29e" },
  teamName: { fontSize: 20, fontWeight: "700", color: "#1c1917" },
  link: { color: "#4f46e5" },
  switcher: { marginTop: 8, flexGrow: 0 },
  switcherItem: { marginRight: 16, paddingVertical: 4 },
  selectedTeam: { fontWeight: "600", color: "#4f46e5" },
  otherTeam: { color: "#78716c" },
});
