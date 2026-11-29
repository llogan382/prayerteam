import { NewPrayerRequest, type Problem } from "@prayerteam/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../../api";
import { refreshAll } from "../../prayer";
import { Button, Loading, Notice, TextField } from "../../ui";

type FieldErrors = Partial<Record<keyof NewPrayerRequest, string>>;

function fieldErrors(issues: { path: string; message: string }[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of issues) {
    if ((path === "title" || path === "details") && !errors[path]) errors[path] = message;
  }
  return errors;
}

// Compose (#33): full screen, posting to one of the viewer's own Teams,
// starting with the one they were viewing.
export default function Compose() {
  const params = useLocalSearchParams<{ team?: string }>();
  const teams = api.query.useQuery("get", "/api/teams");
  const post = api.query.useMutation("post", "/api/teams/{teamId}/prayer-requests");
  const [chosen, setChosen] = useState<string>();
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);

  if (teams.isPending) return <Loading testID="compose-loading" />;
  // A Church Admin sees every Team but posts only in their own.
  const mine = teams.data?.items.filter((team) => team.isMember) ?? [];
  const team = mine.find((t) => t.id === (chosen ?? params.team)) ?? mine[0];

  async function submit() {
    if (!team) return;
    // The shared schema, so the app and the API apply the same rules.
    const parsed = NewPrayerRequest.safeParse({ title, ...(details.trim() && { details }) });
    if (!parsed.success) {
      return setErrors(fieldErrors(parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))));
    }
    setErrors({});
    setFailed(false);
    try {
      await post.mutateAsync({ params: { path: { teamId: team.id } }, body: parsed.data });
      await refreshAll();
      router.dismissTo({ pathname: "/", params: { team: team.id, tab: "active" } });
    } catch (error) {
      const problem = error as Problem;
      if (problem.code === "validation_failed" && problem.errors) setErrors(fieldErrors(problem.errors));
      else setFailed(true);
    }
  }

  return (
    <View testID="compose" style={styles.screen}>
      <View style={styles.bar}>
        <Pressable testID="compose-cancel" accessibilityRole="button" onPress={() => router.back()}>
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Text style={styles.heading}>New Prayer Request</Text>
        <View style={styles.spacer} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.label}>Team</Text>
        <View style={styles.teams}>
          {mine.map((t) => (
            <Pressable
              key={t.id}
              testID={`compose-team-${t.id}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: t.id === team?.id }}
              onPress={() => setChosen(t.id)}
              style={[styles.teamChip, t.id === team?.id && styles.teamChipSelected]}
            >
              <Text style={t.id === team?.id ? styles.teamChipSelectedText : styles.teamChipText}>{t.name}</Text>
            </Pressable>
          ))}
        </View>
        {team ? (
          <Text testID="compose-visibility" style={styles.visibility}>
            Visible to members of {team.name} and your Church Admins
          </Text>
        ) : (
          <Notice testID="compose-no-team" tone="error">
            You're not in a Team yet, so there's nowhere to post.
          </Notice>
        )}
        <TextField
          testID="compose-title"
          label="Title"
          placeholder="What can we pray for?"
          value={title}
          onChangeText={setTitle}
          error={errors.title}
        />
        <TextField
          testID="compose-details"
          label="Details (optional)"
          multiline
          value={details}
          onChangeText={setDetails}
          error={errors.details}
        />
        {failed ? (
          <Notice testID="compose-error" tone="error">
            Couldn't post your Prayer Request. Check your connection and try again.
          </Notice>
        ) : null}
        {team ? <Button testID="compose-submit" label="Post" busy={post.isPending} onPress={() => void submit()} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderColor: "#e7e5e4",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  cancel: { color: "#78716c" },
  heading: { fontWeight: "600" },
  spacer: { width: 48 },
  body: { padding: 16, gap: 16, width: "100%", maxWidth: 600, alignSelf: "center" },
  label: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", color: "#a8a29e" },
  teams: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  teamChip: { borderRadius: 999, backgroundColor: "#f5f5f4", paddingHorizontal: 12, paddingVertical: 6 },
  teamChipSelected: { backgroundColor: "#4f46e5" },
  teamChipText: { color: "#57534e" },
  teamChipSelectedText: { color: "white", fontWeight: "600" },
  visibility: { borderRadius: 8, backgroundColor: "#eef2ff", padding: 12, color: "#3730a3" },
});
