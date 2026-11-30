import type { NotificationSettings as Settings } from "@prayerteam/domain";
import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { api } from "../../api";
import { Body, Loading, Notice, Screen, TextLink, Title } from "../../ui";

type PushSwitch = keyof Settings["push"];

const switches: { key: PushSwitch; label: string }[] = [
  { key: "newPrayerRequests", label: "New Prayer Requests" },
  { key: "followedActivity", label: "Activity on requests I follow" },
  { key: "prayersForMyRequests", label: "Prayers for my requests" },
];

// Notification settings (#22): three push switches and a mute per Team.
// They stop push only; the in-app list still shows everything. Quiet hours
// are the phone's own Do Not Disturb.
export default function NotificationSettings() {
  const me = api.query.useQuery("get", "/api/me");
  const settings = api.query.useQuery("get", "/api/me/notification-settings");
  const save = api.query.useMutation("put", "/api/me/notification-settings");
  const [failed, setFailed] = useState(false);

  if (settings.isPending || me.isPending) return <Loading testID="notification-settings-loading" />;
  if (settings.isError) {
    return (
      <Screen testID="notification-settings">
        <Notice testID="notification-settings-error" tone="error">
          Couldn't load your settings. Check your connection and try again.
        </Notice>
      </Screen>
    );
  }
  const current = settings.data;
  const ownTeams = me.data?.member?.teams.filter((team) => team.isMember) ?? [];

  async function change(next: Settings) {
    try {
      await save.mutateAsync({ body: next });
      setFailed(false);
      await settings.refetch();
    } catch {
      setFailed(true);
    }
  }
  const muted = new Set(current.mutedTeamIds);

  return (
    <Screen testID="notification-settings">
      <Title>Notifications</Title>
      <Body>Turning these off stops push notifications only. Everything still appears in your notification list.</Body>
      {switches.map(({ key, label }) => (
        <Row
          key={key}
          testID={`notification-setting-${key}`}
          label={label}
          value={current.push[key]}
          onChange={(value) => void change({ ...current, push: { ...current.push, [key]: value } })}
        />
      ))}
      <Text style={styles.heading}>New Prayer Requests by Team</Text>
      {ownTeams.map((team) => (
        <Row
          key={team.id}
          testID={`notification-team-${team.id}`}
          label={team.name}
          value={!muted.has(team.id)}
          onChange={(on) =>
            void change({
              ...current,
              mutedTeamIds: on
                ? current.mutedTeamIds.filter((id) => id !== team.id)
                : [...current.mutedTeamIds, team.id],
            })
          }
        />
      ))}
      {failed ? (
        <Notice testID="notification-settings-save-error" tone="error">
          Couldn't save that change. Check your connection and try again.
        </Notice>
      ) : null}
      <TextLink testID="notification-settings-back" back href="/settings">
        Back to Settings
      </TextLink>
    </Screen>
  );
}

function Row({
  testID,
  label,
  value,
  onChange,
}: {
  testID: string;
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Switch testID={testID} accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 16, fontWeight: "600", color: "#1c1917" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  label: { flexShrink: 1, color: "#44403c" },
});
