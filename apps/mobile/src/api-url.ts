import Constants from "expo-constants";
import { Platform } from "react-native";

// Where the API is. On the web it is same-origin /api, behind CloudFront in
// production (ADR 0005) and the test server's proxy in e2e. Native apps use
// EXPO_PUBLIC_API_URL; in development they fall back to the Metro dev
// server, which proxies /api to the local API (metro.config.js).
export function apiBaseUrl(): string {
  if (Platform.OS === "web") return "";
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured;
  const devServer = Constants.expoConfig?.hostUri;
  if (__DEV__ && devServer) return `http://${devServer}`;
  throw new Error("EXPO_PUBLIC_API_URL must be set for a native build");
}
