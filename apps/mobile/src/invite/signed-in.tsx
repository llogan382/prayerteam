import type { EmailInviteView, Problem } from "@prayerteam/domain";
import { useState } from "react";
import { api } from "../api";
import { signOut } from "../session";
import { Body, Button, Notice } from "../ui";
import { goToJoinedTeam } from "./joined";
import { inviteMessage } from "./messages";

// Signed in as the invited Account: one tap to join, or to become a Church
// Admin for a role-carrying invite (#43).
export function JoinAsSignedIn({ token, invite }: { token: string; invite: EmailInviteView }) {
  const accept = api.query.useMutation("post", "/api/email-invites/by-token/{token}/accept");
  const [problem, setProblem] = useState<string>();

  async function join() {
    try {
      const joined = await accept.mutateAsync({ params: { path: { token } } });
      await goToJoinedTeam(joined.defaultTeamId);
    } catch (error) {
      setProblem(inviteMessage((error as Problem).code));
    }
  }

  const label = invite.carriesChurchAdmin
    ? `Become Church Admin of ${invite.church.name}`
    : `Join ${invite.church.name}`;
  return (
    <>
      {problem ? (
        <Notice testID="invite-error" tone="error">
          {problem}
        </Notice>
      ) : null}
      <Button testID="invite-accept" label={label} busy={accept.isPending} onPress={() => void join()} />
    </>
  );
}

// Signed in as someone else: the invite isn't theirs to accept.
export function OtherAccount({ invite }: { invite: EmailInviteView }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Body testID="invite-other-account">
        This invite is for {invite.email}. Sign out to accept it with that address.
      </Body>
      <Button
        testID="invite-sign-out"
        label="Sign out"
        busy={busy}
        onPress={() => {
          setBusy(true);
          void signOut().finally(() => setBusy(false));
        }}
      />
    </>
  );
}
