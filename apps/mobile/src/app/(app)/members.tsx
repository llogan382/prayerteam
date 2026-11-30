import { api } from "../../api";
import { ChurchMembers } from "../../church-members/members";
import { RemovedMembers } from "../../church-members/removed";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

// A Church Admin's Members (#23): remove one from the Church, and lift the
// bars removal leaves. The API refuses everyone else.
export default function Members() {
  const me = api.query.useQuery("get", "/api/me");
  const church = me.data?.member?.isChurchAdmin ? me.data.member.church : undefined;
  const members = api.query.useQuery("get", "/api/church/members", {}, { enabled: church !== undefined });
  const bars = api.query.useQuery("get", "/api/church/rejoin-bars", {}, { enabled: church !== undefined });
  if (me.isPending || (church && (members.isPending || bars.isPending))) return <Loading testID="members-loading" />;
  const refetch = () => void Promise.all([members.refetch(), bars.refetch()]);
  return (
    <Screen testID="members">
      <Title>Members</Title>
      {church ? (
        <>
          {members.isError || bars.isError ? (
            <Notice testID="members-error" tone="error">
              Couldn't load the Members. Try again.
            </Notice>
          ) : null}
          <ChurchMembers churchName={church.name} members={members.data?.items ?? []} onChange={refetch} />
          <Title>Removed Members</Title>
          <RemovedMembers bars={bars.data?.items ?? []} onChange={refetch} />
        </>
      ) : (
        <Body testID="members-not-admin">Only Church Admins can manage Members.</Body>
      )}
      <TextLink testID="members-settings" back href="/settings">
        Back to Settings
      </TextLink>
    </Screen>
  );
}
