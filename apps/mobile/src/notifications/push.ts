import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "../api";
import { beforeSignOut } from "../session";

// Push on iOS and Android only (#22): the web build has none and relies on
// the in-app list. Every call here does nothing on the web.
const native = Platform.OS !== "web";

if (native) {
  // A push that arrives while the app is open still shows its banner.
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
  });
}

// EAS gives the project id once the app is linked to an EAS project.
// Both are untyped in expo-constants.
type EasConfig = { projectId?: string } | undefined;
function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: EasConfig } | undefined;
  return extra?.eas?.projectId ?? (Constants.easConfig as EasConfig)?.projectId;
}

async function register(ask: boolean): Promise<void> {
  if (!native) return;
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== Notifications.PermissionStatus.GRANTED && ask)
    status = (await Notifications.requestPermissionsAsync()).status;
  const id = projectId();
  if (status !== Notifications.PermissionStatus.GRANTED || !id) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  registeredToken = token;
  // Each start signed in marks the token seen, so it isn't pruned.
  await api.client.PUT("/api/me/push-tokens/{token}", { params: { path: { token } } });
}

let registeredToken: string | undefined;

// How long a sign-out waits to tell the API, so a poor connection doesn't
// hold it up.
const forgetTimeoutMs = 3000;

// Signing out stops this device's pushes, offline too. The API forgets the
// token when it can, and it deletes it with the session anyway. Unregistering
// here needs no network: Expo stops delivering to this device, and the next
// send's DeviceNotRegistered removes any token the API still holds.
async function stopPushHere(sessionValid: boolean): Promise<void> {
  if (!native) return;
  const token = registeredToken;
  registeredToken = undefined;
  asked = false;
  if (token && sessionValid) {
    const forget = api.client.DELETE("/api/me/push-tokens/{token}", { params: { path: { token } } });
    await Promise.race([forget, new Promise((resolve) => setTimeout(resolve, forgetTimeoutMs))]).catch(() => undefined);
  }
  await Notifications.unregisterForNotificationsAsync();
  await Notifications.setBadgeCountAsync(0);
}

beforeSignOut(stopPushHere);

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
