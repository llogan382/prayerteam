import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ForWhom } from "./draft";

const choices: { value: ForWhom; label: string }[] = [
  { value: "me", label: "Me" },
  { value: "named", label: "Someone else" },
  { value: "anonymous", label: "Anonymous" },
];

// Who the Prayer Request is for (#51): the Member posting it, or a
// Submitter who sent it in, named or anonymous.
export function ForWhomPicker({ value, onChoose }: { value: ForWhom; onChoose: (value: ForWhom) => void }) {
  return (
    <>
      <Text style={styles.label}>Who is this for?</Text>
      <View style={styles.choices}>
        {choices.map((choice) => (
          <Pressable
            key={choice.value}
            testID={`compose-for-${choice.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: choice.value === value }}
            onPress={() => onChoose(choice.value)}
            style={[styles.chip, choice.value === value && styles.chipSelected]}
          >
            <Text style={choice.value === value ? styles.chipSelectedText : styles.chipText}>{choice.label}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", color: "#a8a29e" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, backgroundColor: "#f5f5f4", paddingHorizontal: 12, paddingVertical: 6 },
  chipSelected: { backgroundColor: "#4f46e5" },
  chipText: { color: "#57534e" },
  chipSelectedText: { color: "white", fontWeight: "600" },
});
