import { api } from "../../api";
import { Retention } from "../../church-settings/retention";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// A Church Admin's Church settings (#35). The API refuses everyone else.
export default function ChurchSettings() {
  const me = api.query.useQuery("get", "/api/me");
  const isChurchAdmin = me.data?.member?.isChurchAdmin === true;
  const settings = api.query.useQuery("get", "/api/church/settings", {}, { enabled: isChurchAdmin });
  if (me.isPending || (isChurchAdmin && settings.isPending)) return <Loading testID="church-settings-loading" />;
  return (
    <Screen testID="church-settings">
      <Title>Church settings</Title>
      {!isChurchAdmin ? (
        <Body testID="church-settings-not-admin">Only Church Admins can change Church settings.</Body>
      ) : settings.data ? (
        <Retention current={settings.data.retentionPeriod} onSaved={() => void settings.refetch()} />
      ) : (
        <Notice testID="church-settings-error" tone="error">
          Couldn't load the Church settings. Try again.
        </Notice>
      )}
      <TextLink testID="church-settings-back" back href="/settings">
        Back to Settings
      </TextLink>
    </Screen>
  );
}
