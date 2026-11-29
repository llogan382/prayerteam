import { useLocalSearchParams } from "expo-router";
import { api } from "../../../api";
import { Detail } from "../../../prayer-request/detail";
import { Loading, Notice, Screen, TextLink, Title } from "../../../ui";

// A Prayer Request in full (#33): its status, the requester's Answered and
// Archive actions, and Block for everyone else, behind the "⋯" menu.
export default function PrayerRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = api.query.useQuery("get", "/api/prayer-requests/{id}", { params: { path: { id } } });

  if (request.isPending) return <Loading testID="prayer-request-loading" />;
  if (request.isError) {
    if (request.error.code === "not_found") {
      // Hidden and missing look the same (ADR 0004).
      return (
        <Screen testID="prayer-request-not-found">
          <Title>Prayer Request not found</Title>
          <TextLink testID="prayer-request-not-found-back" back href="/">
            Back to your Teams
          </TextLink>
        </Screen>
      );
    }
    return (
      <Screen testID="prayer-request-error">
        <Notice testID="prayer-request-error-message" tone="error">
          Couldn't load this Prayer Request. Check your connection and try again.
        </Notice>
      </Screen>
    );
  }
  return <Detail request={request.data} />;
}
