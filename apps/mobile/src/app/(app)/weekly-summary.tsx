import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { api } from "../../api";
import { Body, Loading, Notice, TextLink, Title } from "../../ui";
import { SummaryText } from "../../weekly-summary/summary-text";

// A Team's Weekly Summary (#52, ADR 0009): the last seven days as plain
// text, for a Church Admin to copy or download and send to people who
// don't use the app. The API refuses everyone else.
export default function WeeklySummary() {
  const { team = "" } = useLocalSearchParams<{ team?: string }>();
  const me = api.query.useQuery("get", "/api/me");
  const isAdmin = me.data?.member?.isChurchAdmin === true;
  const summary = api.query.useQuery(
    "get",
    "/api/teams/{teamId}/weekly-summary",
    { params: { path: { teamId: team } }, parseAs: "text" },
    { enabled: isAdmin && team !== "" },
  );
  if (me.isPending || (isAdmin && summary.isPending)) return <Loading testID="weekly-summary-loading" />;
  return (
    <View testID="weekly-summary" style={styles.screen}>
      <View style={styles.column}>
        <Title>Weekly Summary</Title>
        {isAdmin ? <AdminView teamId={team} text={summary.data} /> : <NotAdmin />}
        <TextLink testID="weekly-summary-back" back href={{ pathname: "/", params: { team } }}>
          Back to the Team
        </TextLink>
      </View>
    </View>
  );
}

function AdminView({ teamId, text }: { teamId: string; text: string | undefined }) {
  return (
    <>
      <Body>The last seven days of this Team's Prayer Requests. Anything you send can't be called back.</Body>
      {text === undefined ? (
        <Notice testID="weekly-summary-error" tone="error">
          Couldn't load the Weekly Summary. Try again.
        </Notice>
      ) : (
        <SummaryText teamId={teamId} text={text} />
      )}
    </>
  );
}

function NotAdmin() {
  return <Body testID="weekly-summary-not-admin">Only Church Admins can share a Team's Weekly Summary.</Body>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", padding: 24, backgroundColor: "#fafaf9" },
  column: { flex: 1, width: "100%", maxWidth: 640, gap: 16 },
});
