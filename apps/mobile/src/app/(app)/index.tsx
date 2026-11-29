import { type PrayerRequest, type PrayerRequestState, prayerRequestStates } from "@prayerteam/domain";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../../api";
import { authorName, tabLabels, timeAgo } from "../../prayer";
import { Loading, Notice } from "../../ui";

const web = Platform.OS === "web";

// The Team feed (#33, prototype variant A from #17): a Team switcher, the
// Active / Answered / Archived tabs with counts, and newest-first cards that
// load more as you scroll. `?team=&tab=` keep the choice in the URL.
export default function Feed() {
  const params = useLocalSearchParams<{ team?: string; tab?: string }>();
  const me = api.query.useQuery("get", "/api/me");
  const teams = api.query.useQuery("get", "/api/teams");
  const team = teams.data?.items.find((t) => t.id === params.team) ?? teams.data?.items[0];
  const tab: PrayerRequestState = prayerRequestStates.find((t) => t === params.tab) ?? "active";

  if (teams.isPending) return <Loading testID="feed-loading" />;
  if (teams.isError) return <FeedError />;
  return (
    <View testID="feed" style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text testID="feed-church" style={styles.church}>
              {me.data?.member?.church.name}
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
          {teams.data.items.map((t) => (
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
        {team ? <Tabs teamId={team.id} tab={tab} /> : null}
      </View>
      {team ? (
        <Cards teamId={team.id} tab={tab} />
      ) : (
        <Text style={styles.empty}>You're not in a Team yet. Ask a Church Admin to add you to one.</Text>
      )}
      {teams.data.items.some((t) => t.isMember) ? (
        <Pressable
          testID="feed-compose"
          accessibilityRole="button"
          accessibilityLabel="New Prayer Request"
          onPress={() => router.push({ pathname: "/compose", params: team?.isMember ? { team: team.id } : {} })}
          style={styles.fab}
        >
          <Text style={styles.fabText}>+</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Tabs({ teamId, tab }: { teamId: string; tab: PrayerRequestState }) {
  const counts = api.query.useQuery("get", "/api/teams/{teamId}/prayer-request-counts", { params: { path: { teamId } } });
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

function Cards({ teamId, tab }: { teamId: string; tab: PrayerRequestState }) {
  // TanStack's own infinite query over the typed client: openapi-react-query
  // sends a missing first cursor as cursor=0, which the API refuses.
  const feed = useInfiniteQuery({
    queryKey: ["get", "/api/teams/{teamId}/prayer-requests", teamId, tab],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await api.client.GET("/api/teams/{teamId}/prayer-requests", {
        params: { path: { teamId }, query: { tab, ...(pageParam !== undefined && { cursor: pageParam }) } },
        signal,
      });
      if (error) throw error;
      return data;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    await feed.refetch();
    setRefreshing(false);
  }

  if (feed.isPending) return <Loading testID="feed-cards-loading" />;
  if (feed.isError) return <FeedError />;
  const items = feed.data.pages.flatMap((page) => page.items);
  return (
    <FlatList
      testID="feed-cards"
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <Card request={item} />}
      onEndReached={() => {
        if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
      }}
      // The web has no pull-to-refresh, so it gets a Refresh row (#17).
      refreshControl={web ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ListHeaderComponent={
        web ? (
          <Pressable testID="feed-refresh" accessibilityRole="button" onPress={() => void refresh()} style={styles.refresh}>
            <Text style={styles.refreshText}>{refreshing ? "Refreshing…" : "↻ Refresh"}</Text>
          </Pressable>
        ) : undefined
      }
      ListEmptyComponent={<Text style={styles.empty}>Nothing here yet.</Text>}
      ListFooterComponent={feed.isFetchingNextPage ? <Loading testID="feed-more-loading" /> : undefined}
      contentContainerStyle={styles.cards}
    />
  );
}

function Card({ request }: { request: PrayerRequest }) {
  return (
    <Pressable
      testID={`prayer-request-${request.id}`}
      accessibilityRole="link"
      onPress={() => router.push({ pathname: "/prayer-requests/[id]", params: { id: request.id } })}
      style={styles.card}
    >
      <Text style={styles.meta}>
        {authorName(request.requester)} · {timeAgo(request.createdAt)}
      </Text>
      <Text testID="prayer-request-card-title" style={styles.title}>
        {request.title}
      </Text>
      {request.details ? (
        <Text numberOfLines={2} style={styles.details}>
          {request.details}
        </Text>
      ) : null}
    </Pressable>
  );
}

function FeedError() {
  return (
    <View style={styles.errorBox}>
      <Notice testID="feed-error" tone="error">
        Couldn't load this Team. Check your connection and try again.
      </Notice>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafaf9" },
  header: { borderBottomWidth: 1, borderColor: "#e7e5e4", backgroundColor: "white", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  church: { fontSize: 12, color: "#a8a29e" },
  teamName: { fontSize: 20, fontWeight: "700", color: "#1c1917" },
  link: { color: "#4f46e5" },
  switcher: { marginTop: 8, flexGrow: 0 },
  switcherItem: { marginRight: 16, paddingVertical: 4 },
  selectedTeam: { fontWeight: "600", color: "#4f46e5" },
  otherTeam: { color: "#78716c" },
  tabs: { marginTop: 8, flexDirection: "row", borderRadius: 8, backgroundColor: "#f5f5f4", padding: 4 },
  tab: { flex: 1, alignItems: "center", borderRadius: 6, paddingVertical: 6 },
  selectedTab: { backgroundColor: "white" },
  tabText: { color: "#78716c" },
  selectedTabText: { fontWeight: "600", color: "#1c1917" },
  cards: { paddingBottom: 120 },
  card: { marginHorizontal: 12, marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e7e5e4", backgroundColor: "white", padding: 16 },
  meta: { fontSize: 12, color: "#a8a29e" },
  title: { marginTop: 4, fontSize: 16, fontWeight: "600", color: "#1c1917" },
  details: { marginTop: 4, color: "#57534e" },
  empty: { padding: 32, textAlign: "center", color: "#a8a29e" },
  refresh: { alignItems: "center", paddingVertical: 8 },
  refreshText: { fontSize: 12, color: "#a8a29e" },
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
  errorBox: { padding: 24 },
});
