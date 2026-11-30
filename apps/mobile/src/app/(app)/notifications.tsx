import { type Notification, notificationText } from "@prayerteam/domain";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { api, throwProblem } from "../../api";
import { openNotification, refreshNotifications } from "../../notifications/use-notifications";
import { timeAgo } from "../../prayer";
import { Loading, Notice } from "../../ui";

// The in-app notification list (#22): the last 30 days, newest first, on
// every platform. Push is extra; everything lands here.
export default function Notifications() {
  const list = useInfiniteQuery({
    queryKey: ["get", "/api/notifications"],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await api.client.GET("/api/notifications", {
        params: { query: pageParam !== undefined ? { cursor: pageParam } : {} },
        signal,
      });
      if (error) throwProblem(error);
      return data;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  async function markAllRead() {
    await api.client.PUT("/api/notifications/read");
    await refreshNotifications();
  }

  return (
    <View testID="notifications" style={styles.screen}>
      <View style={styles.bar}>
        <Pressable testID="notifications-back" accessibilityRole="link" onPress={() => router.dismissTo("/")}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Notifications</Text>
        <Pressable testID="notifications-mark-all-read" accessibilityRole="button" onPress={() => void markAllRead()}>
          <Text style={styles.link}>Mark all read</Text>
        </Pressable>
      </View>
      {list.isPending ? (
        <Loading testID="notifications-loading" />
      ) : list.isError ? (
        <Notice testID="notifications-error" tone="error">
          Couldn't load your notifications. Check your connection and try again.
        </Notice>
      ) : (
        <FlatList
          testID="notifications-list"
          data={list.data.pages.flatMap((page) => page.items)}
          keyExtractor={(entry) => entry.id}
          renderItem={({ item }) => <Entry entry={item} />}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
          ListEmptyComponent={
            <Text testID="notifications-empty" style={styles.empty}>
              Nothing new in the last 30 days.
            </Text>
          }
        />
      )}
    </View>
  );
}

function Entry({ entry }: { entry: Notification }) {
  const text = notificationText({
    kind: entry.kind,
    actorName: entry.actor?.kind === "member" ? entry.actor.displayName : null,
    teamName: entry.team?.name ?? null,
    people: entry.people,
  });
  const unread = entry.readAt === null;
  return (
    <Pressable
      testID={`notification-${entry.id}`}
      accessibilityRole="link"
      accessibilityState={{ selected: unread }}
      onPress={() => openNotification(entry)}
      style={[styles.entry, unread && styles.unread]}
    >
      <Text testID="notification-text" style={[styles.text, unread && styles.unreadText]}>
        {text}
      </Text>
      {entry.snippet ? (
        <Text testID="notification-snippet" numberOfLines={1} style={styles.snippet}>
          {entry.snippet}
        </Text>
      ) : null}
      <Text style={styles.time}>{timeAgo(entry.createdAt)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafaf9" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderColor: "#e7e5e4",
    backgroundColor: "white",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 16, fontWeight: "700", color: "#1c1917" },
  link: { color: "#4f46e5" },
  empty: { padding: 32, textAlign: "center", color: "#a8a29e" },
  entry: {
    borderBottomWidth: 1,
    borderColor: "#e7e5e4",
    backgroundColor: "white",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 2,
  },
  unread: { backgroundColor: "#eef2ff" },
  text: { color: "#44403c" },
  unreadText: { fontWeight: "600", color: "#1c1917" },
  snippet: { color: "#78716c" },
  time: { fontSize: 12, color: "#a8a29e" },
});
