import { DisplayName, type EmailInviteView, type Problem } from "@prayerteam/domain";
import { useState } from "react";
import { api } from "../api";
import { authClient } from "../auth";
import { newPasswordProblem } from "../auth-failure";
import { Field, TextField } from "../fields";
import { Body, Button, Notice, TextLink } from "../ui";
import { Checkbox } from "./checkbox";
import { goToJoinedTeam } from "./joined";
import { inviteMessage } from "./messages";

// Checked here before sending, with the API's rules.
function localProblem(body: { displayName: string; password: string; agreeToTerms: boolean }): string | undefined {
  if (!DisplayName.safeParse(body.displayName).success) return "Choose a display name of up to 60 characters.";
  if (!body.agreeToTerms) return inviteMessage("terms_not_accepted");
  return newPasswordProblem(body.password);
}

// Someone with no Account: a display name, a password and the terms. The
// email is the invite's, fixed (#43).
export function NewPerson({
  token,
  invite,
  onAccountExists,
}: {
  token: string;
  invite: EmailInviteView;
  onAccountExists: () => void;
}) {
  const accept = api.query.useMutation("post", "/api/email-invites/by-token/{token}/accept-new");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function join() {
    const body = { displayName, password, agreeToTerms: agreed };
    setProblem(localProblem(body));
    if (localProblem(body)) return;
    try {
      const joined = await accept.mutateAsync({ params: { path: { token } }, body });
      // The API set the session cookie; tell the auth client to look again.
      authClient.$store.notify("$sessionSignal");
      await goToJoinedTeam(joined.defaultTeamId);
    } catch (error) {
      const { code } = error as Problem;
      if (code === "account_exists_sign_in") onAccountExists();
      setProblem(inviteMessage(code));
    }
  }

  return (
    <>
      <Body testID="invite-email">Your email: {invite.email}</Body>
      <TextField
        testID="invite-display-name"
        label="Your name, as your Church will see it"
        value={displayName}
        onChangeText={setDisplayName}
      />
      <Field
        testID="invite-password"
        label="Choose a password"
        kind="new-password"
        value={password}
        onChangeText={setPassword}
      />
      <Checkbox testID="invite-terms" checked={agreed} onChange={setAgreed}>
        <Body>I agree to the terms of use.</Body>
        <TextLink testID="invite-terms-link" href="/terms">
          Read the terms
        </TextLink>
      </Checkbox>
      {problem ? (
        <Notice testID="invite-error" tone="error">
          {problem}
        </Notice>
      ) : null}
      <Button
        testID="invite-join"
        label={`Join ${invite.church.name}`}
        busy={accept.isPending}
        onPress={() => void join()}
      />
    </>
  );
}
