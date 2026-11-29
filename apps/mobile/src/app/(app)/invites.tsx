import { api } from "../../api";
import { PendingInvites } from "../../church-invites/pending";
import { SendInvite } from "../../church-invites/send";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// A Church Admin's Email Invites (#43): send one, and follow up on the
// pending ones. The API refuses everyone else.
export default function Invites() {
  const me = api.query.useQuery("get", "/api/me");
  const isAdmin = me.data?.member?.isChurchAdmin === true;
  const invites = api.query.useQuery("get", "/api/church/email-invites", {}, { enabled: isAdmin });
  if (me.isPending || (isAdmin && invites.isPending)) return <Loading testID="invites-loading" />;
  return (
    <Screen testID="invites">
      <Title>Invite by email</Title>
      {isAdmin ? (
        <>
          <Body>They'll get a link to join {me.data?.member?.church.name} in your Church's default Team.</Body>
          <SendInvite onSent={() => void invites.refetch()} />
          <Title>Pending invites</Title>
          {invites.isError ? (
            <Notice testID="invites-error" tone="error">
              Couldn't load the pending invites. Try again.
            </Notice>
          ) : (
            <PendingInvites invites={invites.data?.items ?? []} onChange={() => void invites.refetch()} />
          )}
        </>
      ) : (
        <Body testID="invites-not-admin">Only Church Admins can invite people.</Body>
      )}
      <TextLink testID="invites-settings" back href="/settings">
        Back to Settings
      </TextLink>
    </Screen>
  );
}
