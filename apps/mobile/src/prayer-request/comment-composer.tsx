import { NewComment, type Problem } from "@prayerteam/domain";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../api";
import { TextField } from "../fields";
import { refreshAll } from "../prayer";
import { Button, Notice } from "../ui";

// Writing a Comment (#57), checked against the shared schema first so the
// app and the API apply the same rules.

function problemMessage(problem: Problem): string {
  if (problem.code === "prayer_request_archived") return "This Prayer Request is Archived, so it can't take Comments.";
  if (problem.code === "not_found") return "This Prayer Request is no longer available.";
  return "Couldn't post your Comment. Check your connection and try again.";
}

// A refused Comment: the API's message for the box, or a problem to show.
function refusal(thrown: unknown): { error?: string; problem?: Problem } {
  const problem = thrown as Problem;
  const error = problem.code === "validation_failed" ? problem.errors?.[0]?.message : undefined;
  return error ? { error } : { problem };
}

export function Composer({ requestId }: { requestId: string }) {
  const post = api.query.useMutation("post", "/api/prayer-requests/{id}/comments");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [problem, setProblem] = useState<Problem>();

  async function submit() {
    const parsed = NewComment.safeParse({ body });
    setError(parsed.error?.issues[0]?.message);
    setProblem(undefined);
    if (!parsed.success) return;
    try {
      await post.mutateAsync({ params: { path: { id: requestId } }, body: parsed.data });
      setBody("");
      await refreshAll();
    } catch (thrown) {
      const refused = refusal(thrown);
      setError(refused.error);
      setProblem(refused.problem);
    }
  }

  return (
    <View style={styles.composer}>
      <TextField testID="comment-body" label="Add a Comment" value={body} onChangeText={setBody} multiline error={error} />
      {problem ? (
        <Notice testID="comment-error" tone="error">
          {problemMessage(problem)}
        </Notice>
      ) : null}
      <Button testID="comment-post" label="Post Comment" busy={post.isPending} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  composer: { marginTop: 8, gap: 8 },
});
