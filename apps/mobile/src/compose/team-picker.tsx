import type { Team } from "@prayerteam/domain";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Notice } from "../ui";

// Which of the viewer's own Teams to post in, and who will see it there.
export function TeamPicker({
  teams,
  team,
  onChoose,
}: {
  teams: readonly Team[];
  team: Team | undefined;
  onChoose: (id: string) => void;
}) {
  return (
    <>
      <Text style={styles.label}>Team</Text>
      <View style={styles.teams}>
        {teams.map((t) => (
          <Pressable
            key={t.id}
            testID={`compose-team-${t.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: t.id === team?.id }}
            onPress={() => onChoose(t.id)}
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
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", color: "#a8a29e" },
  teams: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  teamChip: { borderRadius: 999, backgroundColor: "#f5f5f4", paddingHorizontal: 12, paddingVertical: 6 },
  teamChipSelected: { backgroundColor: "#4f46e5" },
  teamChipText: { color: "#57534e" },
  teamChipSelectedText: { color: "white", fontWeight: "600" },
  visibility: { borderRadius: 8, backgroundColor: "#eef2ff", padding: 12, color: "#3730a3" },
});
