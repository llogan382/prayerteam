import type { PrayerRequestState } from "@prayerteam/domain";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, throwProblem } from "../api";

// One Team tab's Prayer Requests, a page at a time, with a refresh that
// reports while it runs.
export function useFeedPages(teamId: string, tab: PrayerRequestState) {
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
      if (error) throwProblem(error);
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

  function loadMore() {
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  }

  return { feed, refreshing, refresh, loadMore };
}
