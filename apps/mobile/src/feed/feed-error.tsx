import { StyleSheet, View } from "react-native";
import { Notice } from "../ui";

export function FeedError() {
  return (
    <View style={styles.errorBox}>
      <Notice testID="feed-error" tone="error">
        Couldn't load this Team. Check your connection and try again.
      </Notice>
    </View>
  );
}

const styles = StyleSheet.create({
  errorBox: { padding: 24 },
});
