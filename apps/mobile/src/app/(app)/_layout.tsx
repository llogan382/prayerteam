import { productName } from "@prayerteam/domain";
import { Stack, usePathname } from "expo-router";
import { useState } from "react";
import { api } from "../../api";
import { signOut } from "../../session";
import { ConfirmProvider } from "../../confirm";
import { usePushNotifications } from "../../notifications/use-notifications";
import { Body, Button, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// Settings work for every Account; everything else is for Members.
const forEveryAccount = ["/settings", "/change-password"];

// The signed-in group. An Account with no Church sees the invitation
// screen on every Team route, whichever one it opened (#33).
export default function AppLayout() {
  const pathname = usePathname();
  const me = api.query.useQuery("get", "/api/me");
  usePushNotifications();
  const stack = (
    <ConfirmProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ConfirmProvider>
  );
  if (forEveryAccount.includes(pathname)) return stack;
  if (me.isPending) return <Loading testID="app-loading" />;
  if (me.isError) {
    return (
      <Screen testID="app-error">
        <Notice testID="app-error-message" tone="error">
          Couldn't reach {productName}. Check your connection and try again.
        </Notice>
        <Button testID="app-error-retry" label="Try again" onPress={() => void me.refetch()} />
      </Screen>
    );
  }
  if (!me.data.member) return <NoChurch displayName={me.data.displayName} />;
  return stack;
}

function NoChurch({ displayName }: { displayName: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Screen testID="no-church">
      <Title>You need an invitation from a Church to join</Title>
      <Body testID="no-church-display-name">Signed in as {displayName}</Body>
      <Body>
        {productName} is for the Members of a Church. Ask someone at your Church for an Invite Link or an Email Invite.
      </Body>
      <TextLink testID="no-church-settings" href="/settings">
        Settings
      </TextLink>
      <Button
        testID="no-church-sign-out"
        label="Sign out"
        busy={busy}
        onPress={() => {
          setBusy(true);
          void signOut().finally(() => setBusy(false));
        }}
      />
    </Screen>
  );
}
