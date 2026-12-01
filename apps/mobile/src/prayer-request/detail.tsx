import type { PrayerRequest, Problem } from "@prayerteam/domain";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { authorName, calendarDate, forLine, timeAgo } from "../prayer";
import { Notice } from "../ui";
import { Follow } from "./follow";
import { Prayers } from "./prayers";
import { Thread } from "./thread";
import { type Action, backToFeed, useActions } from "./use-actions";

const statusLine: Record<PrayerRequest["state"], string> = {
  active: "Active",
  answered: "🎉 Answered",
  archived: "🗄 Archived",
};

function problemMessage(problem: Problem): string {
  if (problem.code === "prayer_request_archived") return "This Prayer Request is Archived. Un-archive it to change it.";
  if (problem.code === "not_found") return "This Prayer Request is no longer available.";
  return "Couldn't make that change. Check your connection and try again.";
}

export function Detail({ request }: { request: PrayerRequest }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { actions, problem } = useActions(request, () => setMenuOpen(false));

  return (
    <View testID="prayer-request" style={styles.screen}>
      <View style={styles.bar}>
        <Pressable testID="prayer-request-back" accessibilityRole="link" onPress={() => backToFeed(request.teamId)}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
        {actions.length > 0 ? (
          <Pressable
            testID="prayer-request-menu"
            accessibilityRole="button"
            accessibilityLabel="Actions"
            onPress={() => setMenuOpen(!menuOpen)}
          >
            <Text style={styles.menuButton}>⋯</Text>
          </Pressable>
        ) : null}
      </View>
      {menuOpen ? <ActionMenu actions={actions} /> : null}
      <ScrollView contentContainerStyle={styles.body}>
        <Text testID="prayer-request-status" style={[styles.status, request.state === "answered" && styles.answered]}>
          {statusLine[request.state]}
        </Text>
        <DeletesOn date={request.deletesOn} />
        <Text testID="prayer-request-requester" style={styles.meta}>
          {authorName(request.requester)}
          {forLine(request.submitter)} · {timeAgo(request.createdAt)}
        </Text>
        {request.submitter?.kind === "named" && request.submitter.email ? (
          <Text testID="prayer-request-submitter-email" selectable style={styles.meta}>
            {request.submitter.name}'s email: {request.submitter.email}
          </Text>
        ) : null}
        <Text testID="prayer-request-title" style={styles.title}>
          {request.title}
        </Text>
        {request.details ? (
          <Text testID="prayer-request-details" style={styles.details}>
            {request.details}
          </Text>
        ) : null}
        <Prayers request={request} />
        <Follow request={request} />
        {problem ? (
          <Notice testID="prayer-request-action-error" tone="error">
            {problemMessage(problem)}
          </Notice>
        ) : null}
        <Thread request={request} />
      </ScrollView>
    </View>
  );
}

// When an Archived request is deleted (#35): for its requester and Church
// Admins only, and never when the Church keeps them forever.
function DeletesOn({ date }: { date: string | undefined }) {
  if (!date) return null;
  return (
    <Text testID="prayer-request-deletes-on" style={styles.meta}>
      Will be deleted on {calendarDate(date)}
    </Text>
  );
}

function ActionMenu({ actions }: { actions: Action[] }) {
  return (
    <View testID="prayer-request-actions" style={styles.menu}>
      {actions.map((action) => (
        <Pressable
          key={action.testID}
          testID={action.testID}
          accessibilityRole="menuitem"
          onPress={action.onPress}
          style={styles.menuItem}
        >
          <Text style={action.testID === "action-block" ? styles.destructive : styles.menuText}>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderColor: "#e7e5e4",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  link: { color: "#4f46e5" },
  menuButton: { fontSize: 22, color: "#44403c", paddingHorizontal: 8 },
  menu: {
    alignSelf: "flex-end",
    marginRight: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e7e5e4",
    backgroundColor: "white",
  },
  menuItem: { paddingHorizontal: 16, paddingVertical: 12 },
  menuText: { color: "#1c1917" },
  destructive: { color: "#dc2626" },
  body: { padding: 16, gap: 8 },
  status: { fontSize: 14, color: "#78716c" },
  answered: { color: "#047857" },
  meta: { fontSize: 12, color: "#a8a29e" },
  title: { fontSize: 24, fontWeight: "700", color: "#1c1917" },
  details: { fontSize: 16, lineHeight: 24, color: "#44403c" },
});
