import type { Problem } from "@prayerteam/domain";
import { useState } from "react";
import { api } from "../api";
import { Field } from "../fields";
import { Checkbox } from "../invite/checkbox";
import { signOut } from "../session";
import { Body, Button, Notice } from "../ui";

const messages: Record<string, string> = {
  incorrect_password: "That password is incorrect.",
  rate_limited: "Too many tries. Try again later.",
};

// Delete my Account (#23): the password, the opt-in full delete (off by
// default), and what is kept, in plain words. Immediate: no grace period.
export function DeleteAccountForm({ onDeleted }: { onDeleted: () => void }) {
  const remove = api.query.useMutation("post", "/api/me/deletion");
  const [password, setPassword] = useState("");
  const [deleteContent, setDeleteContent] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function submit() {
    if (!password) return setProblem("Enter your password.");
    try {
      await remove.mutateAsync({ body: { password, deleteContent } });
    } catch (error) {
      return setProblem(
        messages[(error as Problem).code] ?? "Couldn't delete your Account. Check your connection and try again.",
      );
    }
    // Every session is gone already; this forgets this device's, on
    // purpose, so no "signed out" notice follows.
    await signOut();
    onDeleted();
  }

  return (
    <>
      <Body testID="delete-account-kept">
        Your Account is deleted straight away, and every device is signed out. Your email address is erased. Your Prayer
        Requests, Updates and Comments stay with your Teams, credited to "Former member", and your Prayer Requests are
        Archived. Teammates may still recognise what you wrote.
      </Body>
      <Checkbox testID="delete-account-content" checked={deleteContent} onChange={setDeleteContent}>
        <Body>Also delete all my Prayer Requests and Comments</Body>
      </Checkbox>
      {deleteContent ? (
        <Notice testID="delete-account-content-warning" tone="error">
          This deletes your Prayer Requests with everyone's Comments and Updates on them, including the ones you posted
          for someone else, and your Comments and Updates on everyone else's. It can't be undone.
        </Notice>
      ) : null}
      <Field
        testID="delete-account-password"
        label="Password"
        kind="current-password"
        value={password}
        onChangeText={setPassword}
      />
      {problem ? (
        <Notice testID="delete-account-error" tone="error">
          {problem}
        </Notice>
      ) : null}
      <Button
        testID="delete-account-submit"
        label="Delete my Account"
        busy={remove.isPending}
        onPress={() => void submit()}
      />
    </>
  );
}
