import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "../api";

// Push on iOS and Android only (#22): the web build has none and relies on
// the in-app list. Every call here does nothing on the web.
const native = Platform.OS !== "web";

if (native) {
  // A push that arrives while the app is open still shows its banner.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
  });
}

// EAS gives the project id once the app is linked to an EAS project.
function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

async function register(ask: boolean): Promise<void> {
  if (!native) return;
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && ask) status = (await Notifications.requestPermissionsAsync()).status;
  const id = projectId();
  if (status !== "granted" || !id) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  // Each start signed in marks the token seen, so it isn't pruned.
  await api.client.PUT("/api/me/push-tokens/{token}", { params: { path: { token } } });
}

// On start, signed in: registers only if push is already allowed.
export function registerForPushIfAllowed(): void {
  void register(false).catch(() => undefined);
}

// Asked once per launch, after the Member's first meaningful action
// (posting or praying), not at launch, so the reason is clear. The system
// itself asks only once; after that this just registers if allowed.
let asked = false;
export function askForPushAfterAction(): void {
  if (asked) return;
  asked = true;
  void register(true).catch(() => undefined);
}

// The app-icon badge follows the bell's unread count.
export function setBadge(count: number): void {
  if (native) void Notifications.setBadgeCountAsync(count).catch(() => undefined);
}
