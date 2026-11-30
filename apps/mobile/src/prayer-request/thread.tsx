import type { PrayerRequest } from "@prayerteam/domain";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, throwProblem } from "../api";
import { Loading, Notice } from "../ui";
import { useCanWrite } from "./can-write";
import { Composer } from "./composer";
import { Entry } from "./thread-entry";

// The request's thread, oldest first, a page at a time. TanStack's own
// infinite query, as for the feed: openapi-react-query would send cursor=0.
function useThreadPages(id: string) {
  return useInfiniteQuery({
    queryKey: ["get", "/api/prayer-requests/{id}/thread", id],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await api.client.GET("/api/prayer-requests/{id}/thread", {
        params: { path: { id }, query: pageParam !== undefined ? { cursor: pageParam } : {} },
        signal,
      });
      if (error) throwProblem(error);
      return data;
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

// Updates and Comments (#57): the thread, then a composer for Members of
// the Team and whoever manages it (canManage), or a note while the request
// is Archived. Updates are open to them even outside the Team, as their
// other actions are (#33).
export function Thread({ request }: { request: PrayerRequest }) {
  const canWrite = useCanWrite(request);
  const kinds = [
    ...(request.canManage && request.state !== "archived" ? (["update"] as const) : []),
    ...(canWrite ? (["comment"] as const) : []),
  ];
  return (
    <View testID="prayer-request-thread" style={styles.thread}>
      <Text style={styles.heading}>Updates and Comments</Text>
      <Entries requestId={request.id} readOnly={request.state === "archived"} />
      {kinds.length > 0 ? <Composer requestId={request.id} kinds={kinds} /> : null}
      {request.state === "archived" ? (
        <Text testID="prayer-request-read-only" style={styles.empty}>
          Archived Prayer Requests are read-only.
        </Text>
      ) : null}
    </View>
  );
}

// Archived entries stay, but their authors can't delete them until it's
// un-archived.
function Entries({ requestId, readOnly }: { requestId: string; readOnly: boolean }) {
  const thread = useThreadPages(requestId);
  if (thread.isPending) return <Loading testID="prayer-request-thread-loading" />;
  if (thread.isError) {
    return (
      <Notice testID="prayer-request-thread-error" tone="error">
        Couldn't load the Updates and Comments. Check your connection and try again.
      </Notice>
    );
  }
  const entries = thread.data.pages.flatMap((page) => page.items);
  if (entries.length === 0) {
    return (
      <Text testID="prayer-request-thread-empty" style={styles.empty}>
        No Updates or Comments yet.
      </Text>
    );
  }
  return (
    <>
      {entries.map((entry) => (
        <Entry key={entry.id} entry={entry} canDelete={entry.isAuthor && !readOnly} />
      ))}
      {thread.hasNextPage ? (
        <Pressable
          testID="prayer-request-thread-more"
          accessibilityRole="button"
          disabled={thread.isFetchingNextPage}
          onPress={() => void thread.fetchNextPage()}
        >
          <Text style={styles.link}>{thread.isFetchingNextPage ? "Loading…" : "Show more"}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  thread: { marginTop: 24, gap: 12 },
  heading: { fontSize: 16, fontWeight: "600", color: "#1c1917" },
  empty: { fontSize: 14, color: "#a8a29e" },
  link: { color: "#4f46e5" },
});
