import { expoClient } from "@better-auth/expo/client";
import { appPlatformHeader, appVersionHeader } from "@prayerteam/domain";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { apiBaseUrl } from "./api-url";
import { markUpgradeRequired } from "./upgrade";
import { appPlatform, appVersion } from "./version";

const web = Platform.OS === "web";

// Better Auth's client for its own endpoints under /api/auth (ADR 0003). On
// the web it is same-origin and the browser keeps the httpOnly session
// cookie. Native apps keep the session in secure storage through the Expo
// plugin, which sends it as a cookie header with the app's scheme as the
// origin; on the web the plugin does nothing.
export const authClient = createAuthClient({
  baseURL: web ? window.location.origin : apiBaseUrl(),
  basePath: "/api/auth",
  plugins: [expoClient({ storagePrefix: "prayerteam", storage: SecureStore })],
  fetchOptions: {
    // The auth endpoints check the app version too (#32), so an outdated
    // app is told to update before it signs in.
    headers: { [appVersionHeader]: appVersion(), [appPlatformHeader]: appPlatform },
    onError: ({ response }) => {
      if (response.status === 426) markUpgradeRequired();
    },
  },
});

// What our own API needs to see the session (api.ts): on native, the cookie
// the Expo plugin stored. The web sends its cookie itself.
export const sessionHeaders = web
  ? undefined
  : async (): Promise<Record<string, string>> => {
      const cookie = await authClient.getCookie();
      return cookie ? { cookie } : {};
    };
