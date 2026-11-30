import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

// A labelled checkbox, such as agreeing to the terms of use.
export function Checkbox({
  testID,
  checked,
  onChange,
  children,
}: {
  testID: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => onChange(!checked)}
        style={[styles.box, checked && styles.checked]}
      >
        {checked ? <Text style={styles.tick}>✓</Text> : null}
      </Pressable>
      <View style={styles.label}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  box: {
    height: 24,
    width: 24,
    borderWidth: 1,
    borderColor: "#8a8a8a",
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: "#2f5d8a", borderColor: "#2f5d8a" },
  tick: { color: "white", fontSize: 16 },
  label: { flex: 1 },
});
