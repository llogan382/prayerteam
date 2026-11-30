import type { Notification } from "@prayerteam/domain";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { api } from "../api";
import { queryClient } from "../query-client";
import { registerForPushIfAllowed, setBadge } from "./push";

const unreadKey = ["get", "/api/notifications/unread-count"];

// Every screen that shows notifications refetches: the bell, the list.
export function refreshNotifications(): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => String(query.queryKey[1]).startsWith("/api/notifications"),
  });
}

// The bell's number. No realtime in v1 (#22): it refreshes when the app
// returns to the foreground and when a push arrives. The badge follows it.
export function useUnreadCount(): number {
  const unread = api.query.useQuery("get", "/api/notifications/unread-count");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void queryClient.invalidateQueries({ queryKey: unreadKey });
    });
    return () => subscription.remove();
  }, []);
  const count = unread.data?.count ?? 0;
  useEffect(() => setBadge(count), [count]);
  return count;
}

// Where an entry leads: its Prayer Request, or for a Member joining, the
// Members list. Opening it marks it read.
export function openNotification(entry: Pick<Notification, "id" | "prayerRequestId">): void {
  void api.client
    .PUT("/api/notifications/{id}/read", { params: { path: { id: entry.id } } })
    .then(() => refreshNotifications());
  if (entry.prayerRequestId) router.push({ pathname: "/prayer-requests/[id]", params: { id: entry.prayerRequestId } });
  else router.push("/members");
}

// Each tapped push opens once, though the layout remounts (signing out and
// in again) and the launching tap is read again.
const opened = new Set<string>();

function openFromPush(response: Notifications.NotificationResponse): void {
  const tap = response.notification.request.identifier;
  if (opened.has(tap)) return;
  opened.add(tap);
  const data = response.notification.request.content.data as {
    notificationId?: string;
    prayerRequestId?: string | null;
  };
  if (data.notificationId) openNotification({ id: data.notificationId, prayerRequestId: data.prayerRequestId ?? null });
}

// For the signed-in Member's screens, once: registers this device for push
// if allowed, refreshes the bell when a push arrives, and opens what a
// tapped push is about, also when the tap launched the app.
export function usePushNotifications(): void {
  useEffect(() => {
    if (Platform.OS === "web") return;
    registerForPushIfAllowed();
    const received = Notifications.addNotificationReceivedListener(() => void refreshNotifications());
    const tapped = Notifications.addNotificationResponseReceivedListener(openFromPush);
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) openFromPush(response);
    });
    return () => {
      received.remove();
      tapped.remove();
    };
  }, []);
}
