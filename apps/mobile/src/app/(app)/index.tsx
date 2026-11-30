import { type PrayerRequestState, prayerRequestStates, type Team } from "@prayerteam/domain";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../../api";
import { Cards } from "../../feed/cards";
import { FeedError } from "../../feed/feed-error";
import { JoinedNote } from "../../feed/joined-note";
import { TeamHeader } from "../../feed/team-header";
import { Loading } from "../../ui";

// The Team feed (#33, prototype variant A from #17): a Team switcher, the
// Active / Answered / Archived tabs with counts, and newest-first cards that
// load more as you scroll. `?team=&tab=` keep the choice in the URL.
export default function Feed() {
  const params = useLocalSearchParams<{ team?: string; tab?: string }>();
  const me = api.query.useQuery("get", "/api/me");
  const teams = api.query.useQuery("get", "/api/teams");
  const tab: PrayerRequestState = prayerRequestStates.find((t) => t === params.tab) ?? "active";

  if (teams.isPending) return <Loading testID="feed-loading" />;
  if (teams.isError) return <FeedError />;
  const items = teams.data.items;
  const team = items.find((t) => t.id === params.team) ?? items[0];
  return (
    <View testID="feed" style={styles.screen}>
      <TeamHeader
        churchName={me.data?.member?.church.name}
        isChurchAdmin={me.data?.member?.isChurchAdmin === true}
        teams={items}
        team={team}
        tab={tab}
      />
      <JoinedNote />
      {team ? (
        <Cards teamId={team.id} tab={tab} />
      ) : (
        <Text style={styles.empty}>You're not in a Team yet. Ask a Church Admin to add you to one.</Text>
      )}
      {items.some((t) => t.isMember) ? <ComposeButton team={team} /> : null}
    </View>
  );
}

// Compose starts in the Team being viewed when the viewer can post there.
function ComposeButton({ team }: { team: Team | undefined }) {
  return (
    <Pressable
      testID="feed-compose"
      accessibilityRole="button"
      accessibilityLabel="New Prayer Request"
      onPress={() => router.push({ pathname: "/compose", params: team?.isMember ? { team: team.id } : {} })}
      style={styles.fab}
    >
      <Text style={styles.fabText}>+</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafaf9" },
  empty: { padding: 32, textAlign: "center", color: "#a8a29e" },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 32,
    height: 56,
    width: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 28,
    backgroundColor: "#4f46e5",
  },
  fabText: { fontSize: 30, color: "white" },
});
