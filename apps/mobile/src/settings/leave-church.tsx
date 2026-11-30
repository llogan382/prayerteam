import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { refreshAll } from "../prayer";
import { Button, Notice } from "../ui";

// Leave my Church (#23), for Members. The Account stays signed in with no
// Church, and the app shows the invitation screen. What they wrote stays,
// as Former member (ADR 0006).
export function LeaveChurch() {
  const me = api.query.useQuery("get", "/api/me");
  const leave = api.query.useMutation("delete", "/api/church/membership");
  const confirm = useConfirm();
  const [failed, setFailed] = useState(false);
  const church = me.data?.member?.church;
  if (!church) return null;
  const churchName = church.name;

  function onLeave() {
    confirm({
      title: `Leave ${churchName}?`,
      message:
        'Your Prayer Requests, Updates and Comments stay with your Teams, credited to "Former member", and your Prayer Requests are Archived. Teammates may still recognise what you wrote. To come back, you\'ll need a new invitation.',
      confirm: "Leave Church",
      onConfirm: () => {
        setFailed(false);
        leave
          .mutateAsync({})
          .then(async () => {
            await refreshAll();
            router.replace("/");
          })
          .catch(() => setFailed(true));
      },
    });
  }

  return (
    <View testID="settings-leave" style={styles.section}>
      <Text style={styles.heading}>{church.name}</Text>
      {failed ? (
        <Notice testID="settings-leave-error" tone="error">
          Couldn't leave the Church. Check your connection and try again.
        </Notice>
      ) : null}
      <Button testID="settings-leave-church" label="Leave Church" busy={leave.isPending} onPress={onLeave} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { fontSize: 16, fontWeight: "600", color: "#1c1917" },
});
