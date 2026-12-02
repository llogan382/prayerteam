import { Problem, type RetentionPeriod, shortensRetention } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { Body, Notice } from "../ui";

const choices: { period: RetentionPeriod; label: string }[] = [
  { period: "six_months", label: "6 months" },
  { period: "one_year", label: "1 year" },
  { period: "two_years", label: "2 years" },
  { period: "never", label: "Never" },
];

const deletedWithinADay = (count: number) =>
  `${count} Archived Prayer Request${count === 1 ? "" : "s"} will be permanently deleted within a day.`;

// How long Archived Prayer Requests are kept (ADR 0008, #35). Shortening
// it so that some are deleted within a day asks first, with the count; if
// the count changed meanwhile, the API refuses and the app asks again.
export function Retention({ current, onSaved }: { current: RetentionPeriod; onSaved: () => void }) {
  const confirm = useConfirm();
  const save = api.query.useMutation("put", "/api/church/settings");
  const [failed, setFailed] = useState(false);

  async function send(period: RetentionPeriod, confirmedDeletionCount?: number) {
    try {
      await save.mutateAsync({
        body: { retentionPeriod: period, ...(confirmedDeletionCount !== undefined && { confirmedDeletionCount }) },
      });
      setFailed(false);
      onSaved();
    } catch (error) {
      const problem = Problem.safeParse(error);
      const count = problem.data?.deletionCount;
      if (problem.data?.code === "retention_change_needs_confirmation" && count !== undefined) ask(period, count);
      else setFailed(true);
    }
  }

  function ask(period: RetentionPeriod, count: number) {
    confirm({
      title: "Delete Archived Prayer Requests?",
      message: deletedWithinADay(count),
      confirm: "Delete and save",
      onConfirm: () => void send(period, count),
    });
  }

  async function choose(period: RetentionPeriod) {
    if (period === current) return;
    if (!shortensRetention(current, period)) return send(period);
    const { data, error } = await api.client.GET("/api/church/retention-preview", { params: { query: { period } } });
    if (error) return setFailed(true);
    if (data.deletionCount === 0) return send(period);
    ask(period, data.deletionCount);
  }

  return (
    <View testID="retention" style={styles.section}>
      <Text style={styles.heading}>Keep Archived Prayer Requests for</Text>
      <Body>
        Archived Prayer Requests, with their Updates, Comments and prayers, are permanently deleted this long after each
        was archived. This can't be undone. A requester can un-archive a request to keep it.
      </Body>
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {choices.map(({ period, label }) => (
          <Pressable
            key={period}
            testID={`retention-${period}`}
            accessibilityRole="radio"
            aria-checked={period === current}
            disabled={save.isPending}
            onPress={() => void choose(period)}
            style={[styles.choice, period === current && styles.chosen]}
          >
            <Text style={period === current ? styles.chosenText : styles.choiceText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {failed ? (
        <Notice testID="retention-error" tone="error">
          Couldn't save that change. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { fontSize: 16, fontWeight: "600", color: "#1c1917" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderRadius: 999, borderWidth: 1, borderColor: "#d6d3d1", paddingHorizontal: 14, paddingVertical: 8 },
  chosen: { borderColor: "#4f46e5", backgroundColor: "#4f46e5" },
  choiceText: { color: "#44403c" },
  chosenText: { color: "white", fontWeight: "600" },
});
