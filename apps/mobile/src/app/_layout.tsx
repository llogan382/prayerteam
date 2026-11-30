import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { Platform } from "react-native";
import { useSessionState } from "../session";
import { ForcedUpdate } from "../forced-update";
import { queryClient } from "../query-client";
import { Loading } from "../ui";
import { useUpgradeRequired } from "../upgrade";

export default function RootLayout() {
  // The web build is always the newest, so it is never forced to update.
  const forcedUpdate = useUpgradeRequired() && Platform.OS !== "web";
  return <QueryClientProvider client={queryClient}>{forcedUpdate ? <ForcedUpdate /> : <Routes />}</QueryClientProvider>;
}

// Signed-out Accounts see only the auth group, signed-in ones only the app
// group (#32); either is sent to the other's first screen. Nothing renders
// until the session is known, so a signed-out screen never flashes a
// signed-in one. The reset and invite pages are open to both, since their
// links are opened from an email, and so are the terms they link to, and
// Delete Account, the public deletion page (#23). The not-found screen
// (+not-found, #28) needs no entry: Expo Router serves it outside both
// guards. This is UX only: the API enforces every rule.
function Routes() {
  const session = useSessionState();
  if (session === "loading") return <Loading testID="session-loading" />;
  const signedIn = session === "signed-in";
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="invite/[token]" />
      <Stack.Screen name="terms" />
      <Stack.Screen name="delete-account" />
    </Stack>
  );
}
