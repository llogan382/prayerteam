import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../../api";
import { ForWhomPicker } from "../../compose/for-whom-picker";
import { TeamPicker } from "../../compose/team-picker";
import { useCompose } from "../../compose/use-compose";
import { TextField } from "../../fields";
import { Button, Loading, Notice } from "../../ui";

// Compose (#33): full screen, posting to one of the viewer's own Teams,
// starting with the one they were viewing.
export default function Compose() {
  const params = useLocalSearchParams<{ team?: string }>();
  const teams = api.query.useQuery("get", "/api/teams");
  const form = useCompose();
  const [chosen, setChosen] = useState<string>();

  if (teams.isPending) return <Loading testID="compose-loading" />;
  // A Church Admin sees every Team but posts only in their own.
  const mine = teams.data?.items.filter((team) => team.isMember) ?? [];
  const team = mine.find((t) => t.id === (chosen ?? params.team)) ?? mine[0];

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
        <TeamPicker teams={mine} team={team} onChoose={setChosen} />
        <ForWhomPicker value={form.forWhom} onChoose={form.setForWhom} />
        {form.forWhom === "named" ? (
          <>
            <TextField
              testID="compose-submitter-name"
              label="Their name"
              value={form.submitterName}
              onChangeText={form.setSubmitterName}
              error={form.errors.submitterName}
            />
            <TextField
              testID="compose-submitter-email"
              label="Their email (optional)"
              keyboard="email"
              value={form.submitterEmail}
              onChangeText={form.setSubmitterEmail}
              error={form.errors.submitterEmail}
            />
          </>
        ) : null}
        <TextField
          testID="compose-title"
          label="Title"
          placeholder="What can we pray for?"
          value={form.title}
          onChangeText={form.setTitle}
          error={form.errors.title}
        />
        <TextField
          testID="compose-details"
          label="Details (optional)"
          multiline
          value={form.details}
          onChangeText={form.setDetails}
          error={form.errors.details}
        />
        {form.failed ? (
          <Notice testID="compose-error" tone="error">
            Couldn't post your Prayer Request. Check your connection and try again.
          </Notice>
        ) : null}
        {team ? (
          <Button testID="compose-submit" label="Post" busy={form.posting} onPress={() => void form.submit(team)} />
        ) : null}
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
});
