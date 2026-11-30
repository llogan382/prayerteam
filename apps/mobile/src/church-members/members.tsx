import type { ChurchMember } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { refreshAll } from "../prayer";
import { Notice } from "../ui";
import { MemberTeams } from "./teams";

// The Church's Members, each with their Teams and Remove from Church (#23),
// apart from Church Admins, whom only the Platform Admin can remove.
export function ChurchMembers({
  churchName,
  members,
  onChange,
}: {
  churchName: string;
  members: ChurchMember[];
  onChange: () => void;
}) {
  const remove = api.query.useMutation("delete", "/api/church/members/{memberId}");
  const confirm = useConfirm();
  const [failed, setFailed] = useState(false);

  function onRemove(member: ChurchMember) {
    confirm({
      title: `Remove ${member.displayName} from ${churchName}?`,
      message: `They'll be signed out on every device, and can't rejoin until you lift the bar under Removed Members. What they wrote stays with their Teams, credited to "Former member", and their Prayer Requests are Archived.`,
      confirm: "Remove",
      onConfirm: () => {
        remove
          .mutateAsync({ params: { path: { memberId: member.id } } })
          .then(async () => {
            setFailed(false);
            onChange();
            await refreshAll();
          })
          .catch(() => setFailed(true));
      },
    });
  }

  return (
    <View style={styles.list}>
      {members.map((member) => (
        <View key={member.id} testID={`member-${member.id}`} style={styles.member}>
          <View style={styles.row}>
            <Text style={styles.name}>
              {member.displayName}
              {member.isChurchAdmin ? <Text style={styles.role}> · Church Admin</Text> : null}
            </Text>
            {member.isChurchAdmin ? null : (
              <Pressable
                testID={`member-remove-${member.id}`}
                accessibilityRole="button"
                disabled={remove.isPending}
                onPress={() => onRemove(member)}
              >
                <Text style={styles.action}>Remove</Text>
              </Pressable>
            )}
          </View>
          <MemberTeams member={member} onChange={onChange} />
        </View>
      ))}
      {failed ? (
        <Notice testID="members-remove-error" tone="error">
          Couldn't remove them. Check your connection and try again.
        </Notice>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  list: { gap: 12 },
  member: { gap: 2 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, gap: 12 },
  name: { fontSize: 16, flexShrink: 1 },
  role: { fontSize: 14, opacity: 0.7 },
  action: { fontSize: 16, color: "#2f5d8a" },
});
