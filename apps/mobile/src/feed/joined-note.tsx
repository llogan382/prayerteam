import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { joinedNote } from "../invite/joined";

// Once, after joining on the web: the app works with the same details
// (#43). Native users are already in the app.
export function JoinedNote() {
  const show = joinedNote.useValue();
  if (!show || Platform.OS !== "web") return null;
  return (
    <View testID="joined-note" style={styles.note}>
      <Text style={styles.text}>
        Welcome! You can also install Prayer Team on your phone and sign in there with the same email and password.
      </Text>
      <Pressable testID="joined-note-dismiss" accessibilityRole="button" onPress={joinedNote.clear}>
        <Text style={styles.dismiss}>Dismiss</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { margin: 16, padding: 12, gap: 8, borderRadius: 8, backgroundColor: "#eef2ff" },
  text: { fontSize: 15 },
  dismiss: { fontSize: 15, color: "#4f46e5" },
});
