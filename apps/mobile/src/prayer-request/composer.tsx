import { NewComment, NewUpdate, type Problem } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { TextField } from "../fields";
import { refreshAll } from "../prayer";
import { Button, Notice } from "../ui";

// Writing in the thread (#57): a Comment, or for the requester an Update,
// checked against the shared schema first so the app and the API apply the
// same rules.

type Kind = "comment" | "update";

const words: Record<
  Kind,
  { schema: typeof NewComment | typeof NewUpdate; label: string; post: string; noun: string; plural: string }
> = {
  comment: { schema: NewComment, label: "Add a Comment", post: "Post Comment", noun: "Comment", plural: "Comments" },
  update: { schema: NewUpdate, label: "Share an Update", post: "Post Update", noun: "Update", plural: "Updates" },
};

function problemMessage(problem: Problem, kind: Kind): string {
  const { noun, plural } = words[kind];
  if (problem.code === "prayer_request_archived") return `This Prayer Request is Archived, so it can't take ${plural}.`;
  if (problem.code === "not_found") return "This Prayer Request is no longer available.";
  return `Couldn't post your ${noun}. Check your connection and try again.`;
}

// A refused post: the API's message for the box, or a problem to show.
function refusal(thrown: unknown): { error?: string; problem?: Problem } {
  const problem = thrown as Problem;
  const error = problem.code === "validation_failed" ? problem.errors?.[0]?.message : undefined;
  return error ? { error } : { problem };
}

// `kinds` lists what the viewer may write: Comments for Members of the
// Team, Updates for the requester. A choice appears when there are both.
export function Composer({ requestId, kinds }: { requestId: string; kinds: readonly Kind[] }) {
  const postComment = api.query.useMutation("post", "/api/prayer-requests/{id}/comments");
  const postUpdate = api.query.useMutation("post", "/api/prayer-requests/{id}/updates");
  const [kind, setKind] = useState<Kind>(kinds[0] ?? "comment"); // Thread passes at least one
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [problem, setProblem] = useState<Problem>();
  const post = kind === "update" ? postUpdate : postComment;
  const { schema, label } = words[kind];

  async function submit() {
    const parsed = schema.safeParse({ body });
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

  function choose(next: Kind) {
    setKind(next);
    setError(undefined);
    setProblem(undefined);
  }

  return (
    <View style={styles.composer}>
      {kinds.length > 1 ? (
        <View accessibilityRole="tablist" style={styles.kinds}>
          {kinds.map((each) => (
            <Pressable
              key={each}
              testID={`composer-kind-${each}`}
              accessibilityRole="tab"
              aria-selected={each === kind}
              onPress={() => choose(each)}
              style={[styles.kind, each === kind && styles.chosen]}
            >
              <Text style={[styles.kindText, each === kind && styles.chosenText]}>{words[each].noun}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextField testID="composer-body" label={label} value={body} onChangeText={setBody} multiline error={error} />
      {problem ? (
        <Notice testID="composer-error" tone="error">
          {problemMessage(problem, kind)}
        </Notice>
      ) : null}
      <Button testID="composer-post" label={words[kind].post} busy={post.isPending} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  composer: { marginTop: 8, gap: 8 },
  kinds: { flexDirection: "row", gap: 8 },
  kind: { borderRadius: 999, borderWidth: 1, borderColor: "#e7e5e4", paddingHorizontal: 12, paddingVertical: 6 },
  chosen: { borderColor: "#4f46e5", backgroundColor: "#eef2ff" },
  kindText: { fontSize: 13, color: "#57534e" },
  chosenText: { color: "#4338ca", fontWeight: "600" },
});
