import type { ThreadEntry } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { authorName, refreshAll, timeAgo } from "../prayer";
import { Notice } from "../ui";

// One Comment in the thread, with Delete for its author (#57).
export function Entry({ entry }: { entry: ThreadEntry }) {
  const confirm = useConfirm();
  const remove = api.query.useMutation("delete", "/api/comments/{id}");
  const [failed, setFailed] = useState(false);
  function onDelete() {
    confirm({
      title: "Delete your Comment?",
      message: "It will be gone for everyone.",
      confirm: "Delete",
      onConfirm: () => {
        setFailed(false);
        remove
          .mutateAsync({ params: { path: { id: entry.id } } })
          .then(refreshAll)
          .catch(() => setFailed(true));
      },
    });
  }
  return (
    <View testID={`thread-entry-${entry.id}`} style={styles.entry}>
      <View style={styles.entryBar}>
        <Text testID="thread-entry-author" style={styles.meta}>
          {authorName(entry.author)} · {timeAgo(entry.createdAt)}
        </Text>
        {entry.isAuthor ? (
          <Pressable testID="thread-entry-delete" accessibilityRole="button" accessibilityLabel="Delete your Comment" onPress={onDelete}>
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        ) : null}
      </View>
      <Text testID="thread-entry-body" style={styles.body}>
        {entry.body}
      </Text>
      {failed ? (
        <Notice testID="thread-entry-delete-error" tone="error">
          Couldn't delete your Comment. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { gap: 4, borderBottomWidth: 1, borderColor: "#f5f5f4", paddingBottom: 12 },
  entryBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  meta: { fontSize: 12, color: "#a8a29e" },
  delete: { fontSize: 12, color: "#dc2626" },
  body: { fontSize: 15, lineHeight: 22, color: "#44403c" },
});
