import type { Problem } from "@prayerteam/domain";
import { useLocalSearchParams } from "expo-router";
import { api } from "../../api";
import { authClient } from "../../auth";
import { finalRefusals, inviteMessage } from "../../invite/messages";
import { NewPerson } from "../../invite/new-person";
import { SignInToAccept } from "../../invite/sign-in-to-accept";
import { JoinAsSignedIn, OtherAccount } from "../../invite/signed-in";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// An Email Invite's page (#43): open signed in or out, since its link is
// opened from an email. It shows the Church and who invited them, then the
// one way forward for this browser's session.
export default function Invite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const session = authClient.useSession();
  const view = api.query.useQuery("get", "/api/email-invites/by-token/{token}", { params: { path: { token } } }, { retry: false });

  if (view.isPending || (session.isPending && !session.data)) return <Loading testID="invite-loading" />;
  if (view.isError) {
    const code = (view.error as Problem).code;
    return (
      <Screen testID="invite-refused">
        <Title>Prayer Team invite</Title>
        <Notice testID={`invite-refused-${finalRefusals.includes(code) ? code : "other"}`} tone="error">
          {inviteMessage(code)}
        </Notice>
        <TextLink testID="invite-home" href="/">
          Go to Prayer Team
        </TextLink>
      </Screen>
    );
  }
  const invite = view.data;
  const signedInAs = session.data?.user.email;
  return (
    <Screen testID="invite">
      <Title testID="invite-church">Join {invite.church.name}</Title>
      <Body testID="invite-inviter">
        {invite.inviterName} invited you to join {invite.church.name} on Prayer Team
        {invite.carriesChurchAdmin ? " as a Church Admin" : ""}.
      </Body>
      {signedInAs === invite.email ? (
        <JoinAsSignedIn token={token} invite={invite} />
      ) : signedInAs ? (
        <OtherAccount invite={invite} />
      ) : invite.accountExists ? (
        <SignInToAccept invite={invite} />
      ) : (
        <NewPerson token={token} invite={invite} onAccountExists={() => void view.refetch()} />
      )}
    </Screen>
  );
}
