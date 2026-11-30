import type { ChurchMember, Problem } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { refreshAll } from "../prayer";
import { Notice } from "../ui";

// A Member's Teams, each with Remove from Team (#23) while they have more
// than one: a Member is in one or more Teams, so the last one stays.
export function MemberTeams({ member, onChange }: { member: ChurchMember; onChange: () => void }) {
  const remove = api.query.useMutation("delete", "/api/church/members/{memberId}/teams/{teamId}");
  const confirm = useConfirm();
  const [error, setError] = useState<string>();
  const removable = !member.isChurchAdmin && member.teams.length > 1;

  function onRemove(team: ChurchMember["teams"][number]) {
    confirm({
      title: `Remove ${member.displayName} from ${team.name}?`,
      message: `They stay in the Church and their other Teams. What they wrote in ${team.name} stays there, credited to "Former member", and their Prayer Requests there are Archived.`,
      confirm: "Remove",
      onConfirm: () => {
        remove
          .mutateAsync({ params: { path: { memberId: member.id, teamId: team.id } } })
          .then(async () => {
            setError(undefined);
            onChange();
            await refreshAll();
          })
          .catch((problem: Problem) =>
            setError(
              problem.code === "cannot_remove_from_last_team"
                ? "That's their only Team. Remove them from the Church instead."
                : "Couldn't remove them from the Team. Check your connection and try again.",
            ),
          );
      },
    });
  }

  return (
    <View testID={`member-teams-${member.id}`}>
      {member.teams.map((team) => (
        <View key={team.id} style={styles.row}>
          <Text style={styles.role}>{team.name}</Text>
          {removable ? (
            <Pressable
              testID={`member-remove-team-${member.id}-${team.id}`}
              accessibilityRole="button"
              disabled={remove.isPending}
              onPress={() => onRemove(team)}
            >
              <Text style={styles.action}>Remove from Team</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {error ? (
        <Notice testID="members-remove-team-error" tone="error">
          {error}
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  role: { fontSize: 14, opacity: 0.7 },
  action: { fontSize: 14, color: "#2f5d8a" },
});
