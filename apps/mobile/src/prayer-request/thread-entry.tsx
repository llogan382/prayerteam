import type { ThreadEntry } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { authorName, refreshAll, timeAgo } from "../prayer";
import { Notice } from "../ui";

// One Update or Comment in the thread, with Delete for its author (#57).
// Updates are the requester's news, so they stand out.
export function Entry({ entry, canDelete }: { entry: ThreadEntry; canDelete: boolean }) {
  const confirm = useConfirm();
  const removeComment = api.query.useMutation("delete", "/api/comments/{id}");
  const removeUpdate = api.query.useMutation("delete", "/api/updates/{id}");
  const [failed, setFailed] = useState(false);
  const isUpdate = entry.kind === "update";
  const noun = isUpdate ? "Update" : "Comment";
  const remove = isUpdate ? removeUpdate : removeComment;
  function onDelete() {
    confirm({
      title: `Delete your ${noun}?`,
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
    <View testID={`thread-entry-${entry.id}`} style={[styles.entry, isUpdate && styles.update]}>
      <View style={styles.entryBar}>
        <Text testID="thread-entry-author" style={[styles.meta, isUpdate && styles.updateMeta]}>
          {isUpdate ? `UPDATE from ${authorName(entry.author)}` : authorName(entry.author)} · {timeAgo(entry.createdAt)}
        </Text>
        {canDelete ? (
          <Pressable
            testID="thread-entry-delete"
            accessibilityRole="button"
            accessibilityLabel={`Delete your ${noun}`}
            onPress={onDelete}
          >
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        ) : null}
      </View>
      <Text testID="thread-entry-body" style={styles.body}>
        {entry.body}
      </Text>
      {failed ? (
        <Notice testID="thread-entry-delete-error" tone="error">
          Couldn't delete your {noun}. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { gap: 4, borderBottomWidth: 1, borderColor: "#f5f5f4", paddingBottom: 12 },
  entryBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  update: {
    borderRadius: 8,
    borderBottomWidth: 0,
    backgroundColor: "#fffbeb",
    borderLeftWidth: 3,
    borderLeftColor: "#f59e0b",
    padding: 12,
  },
  meta: { fontSize: 12, color: "#a8a29e" },
  updateMeta: { color: "#b45309", fontWeight: "600" },
  delete: { fontSize: 12, color: "#dc2626" },
  body: { fontSize: 15, lineHeight: 22, color: "#44403c" },
});
