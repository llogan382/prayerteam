import type { PrayerRequest, PrayerRequestState } from "@prayerteam/domain";
import { router } from "expo-router";
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { authorName, forLine, timeAgo } from "../prayer";
import { Loading } from "../ui";
import { FeedError } from "./feed-error";
import { useFeedPages } from "./use-feed-pages";

const web = Platform.OS === "web";

// A tab's newest-first cards, loading more as you scroll.
export function Cards({ teamId, tab }: { teamId: string; tab: PrayerRequestState }) {
  const { feed, refreshing, refresh, loadMore } = useFeedPages(teamId, tab);

  if (feed.isPending) return <Loading testID="feed-cards-loading" />;
  if (feed.isError) return <FeedError />;
  return (
    <FlatList
      testID="feed-cards"
      data={feed.data.pages.flatMap((page) => page.items)}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <Card request={item} />}
      onEndReached={loadMore}
      // The web has no pull-to-refresh, so it gets a Refresh row (#17).
      refreshControl={web ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ListHeaderComponent={web ? <RefreshRow refreshing={refreshing} onPress={() => void refresh()} /> : undefined}
      ListEmptyComponent={<Text style={styles.empty}>Nothing here yet.</Text>}
      ListFooterComponent={feed.isFetchingNextPage ? <Loading testID="feed-more-loading" /> : undefined}
      contentContainerStyle={styles.cards}
    />
  );
}

function RefreshRow({ refreshing, onPress }: { refreshing: boolean; onPress: () => void }) {
  return (
    <Pressable testID="feed-refresh" accessibilityRole="button" onPress={onPress} style={styles.refresh}>
      <Text style={styles.refreshText}>{refreshing ? "Refreshing…" : "↻ Refresh"}</Text>
    </Pressable>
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
        {authorName(request.requester)}
        {forLine(request.submitter)} · {timeAgo(request.createdAt)}
      </Text>
      <Text testID="prayer-request-card-title" style={styles.title}>
        {request.title}
      </Text>
      {request.details ? (
        <Text numberOfLines={2} style={styles.details}>
          {request.details}
        </Text>
      ) : null}
      {request.latestUpdate ? (
        <View testID="prayer-request-card-update" style={styles.update}>
          <Text style={styles.updateLabel}>UPDATE · {timeAgo(request.latestUpdate.createdAt)}</Text>
          <Text numberOfLines={2} style={styles.updateBody}>
            {request.latestUpdate.body}
          </Text>
        </View>
      ) : null}
      <View style={styles.countRow}>
        <Text
          testID="prayer-request-card-prayers"
          accessibilityLabel={`${request.prayers.people} prayed`}
          style={styles.counts}
        >
          🙏 {request.prayers.people}
        </Text>
        <Text
          testID="prayer-request-card-comments"
          accessibilityLabel={`${request.commentCount} Comments`}
          style={styles.counts}
        >
          💬 {request.commentCount}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cards: { paddingBottom: 120 },
  card: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e7e5e4",
    backgroundColor: "white",
    padding: 16,
  },
  meta: { fontSize: 12, color: "#a8a29e" },
  title: { marginTop: 4, fontSize: 16, fontWeight: "600", color: "#1c1917" },
  details: { marginTop: 4, color: "#57534e" },
  // The latest Update, highlighted as in the thread (#57).
  update: {
    marginTop: 8,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#f59e0b",
    backgroundColor: "#fffbeb",
    padding: 8,
  },
  updateLabel: { fontSize: 11, fontWeight: "600", color: "#b45309" },
  updateBody: { marginTop: 2, color: "#44403c" },
  countRow: { marginTop: 8, flexDirection: "row", gap: 16 },
  counts: { fontSize: 12, color: "#78716c" },
  empty: { padding: 32, textAlign: "center", color: "#a8a29e" },
  refresh: { alignItems: "center", paddingVertical: 8 },
  refreshText: { fontSize: 12, color: "#a8a29e" },
});
