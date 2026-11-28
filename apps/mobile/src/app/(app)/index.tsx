import { productName } from "@prayerteam/domain";
import { api } from "../../api";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// Home, signed in: the Account's display name from GET /api/me, standing in
// for the Team feed that comes later.
export default function Home() {
  const me = api.query.useQuery("get", "/api/me");

  if (me.isPending) return <Loading testID="home-loading" />;
  return (
    <Screen testID="home">
      {me.isError ? (
        <Notice testID="home-error" tone="error">
          Couldn't reach {productName}. Check your connection and try again.
        </Notice>
      ) : (
        <>
          <Title testID="home-display-name">{me.data.displayName}</Title>
          <Body>Your Team's Prayer Requests will appear here.</Body>
        </>
      )}
      <TextLink testID="home-settings" href="/settings">
        Settings
      </TextLink>
    </Screen>
  );
}
