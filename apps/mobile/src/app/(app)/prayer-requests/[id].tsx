import type { PrayerRequest, Problem } from "@prayerteam/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../../../api";
import { useConfirm } from "../../../confirm";
import { authorName, refreshAll, timeAgo } from "../../../prayer";
import { Loading, Notice, Screen, TextLink, Title } from "../../../ui";

// Back to the request's Team, also when the detail was opened by a link
// with nothing to go back to.
function backToFeed(teamId?: string) {
  router.dismissTo({ pathname: "/", params: teamId ? { team: teamId } : {} });
}

// A Prayer Request in full (#33): its status, the requester's Answered and
// Archive actions, and Block for everyone else, behind the "⋯" menu.
export default function PrayerRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = api.query.useQuery("get", "/api/prayer-requests/{id}", { params: { path: { id } } });

  if (request.isPending) return <Loading testID="prayer-request-loading" />;
  if (request.isError) {
    if (request.error.code === "not_found") {
      // Hidden and missing look the same (ADR 0004).
      return (
        <Screen testID="prayer-request-not-found">
          <Title>Prayer Request not found</Title>
          <TextLink testID="prayer-request-not-found-back" back href="/">
            Back to your Teams
          </TextLink>
        </Screen>
      );
    }
    return (
      <Screen testID="prayer-request-error">
        <Notice testID="prayer-request-error-message" tone="error">
          Couldn't load this Prayer Request. Check your connection and try again.
        </Notice>
      </Screen>
    );
  }
  return <Detail request={request.data} />;
}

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

interface Action {
  testID: string;
  label: string;
  onPress: () => void;
}

// The "⋯" menu: the requester's Answered and Archive actions, or Block for
// anyone else's request. Each action refreshes every screen afterwards; a
// refusal (such as prayer_request_archived) is shown on the detail.
function useActions(request: PrayerRequest, closeMenu: () => void) {
  const confirm = useConfirm();
  const [problem, setProblem] = useState<Problem>();
  const path = { params: { path: { id: request.id } } };
  const markAnswered = api.query.useMutation("put", "/api/prayer-requests/{id}/answered");
  const unmarkAnswered = api.query.useMutation("delete", "/api/prayer-requests/{id}/answered");
  const archive = api.query.useMutation("put", "/api/prayer-requests/{id}/archived");
  const unarchive = api.query.useMutation("delete", "/api/prayer-requests/{id}/archived");
  const block = api.query.useMutation("put", "/api/blocks/{memberId}");

  const run = (change: () => Promise<unknown>, after?: () => void) => async () => {
    closeMenu();
    try {
      await change();
      setProblem(undefined);
      await refreshAll();
      after?.();
    } catch (error) {
      setProblem(error as Problem);
    }
  };
  const action = (testID: string, label: string, change: () => Promise<unknown>): Action => ({
    testID,
    label,
    onPress: () => void run(change)(),
  });

  let actions: Action[] = [];
  if (request.isRequester && request.state === "archived") {
    actions = [action("action-unarchive", "Un-archive", () => unarchive.mutateAsync(path))];
  } else if (request.isRequester) {
    actions = [
      request.state === "answered"
        ? action("action-unmark-answered", "Un-mark Answered", () => unmarkAnswered.mutateAsync(path))
        : action("action-mark-answered", "Mark Answered", () => markAnswered.mutateAsync(path)),
      action("action-archive", "Archive", () => archive.mutateAsync(path)),
    ];
  } else if (request.requester.kind === "member") {
    const { id: memberId, displayName } = request.requester;
    const blockAndLeave = run(
      () => block.mutateAsync({ params: { path: { memberId } } }),
      () => backToFeed(request.teamId),
    );
    actions = [
      {
        testID: "action-block",
        label: `Block ${displayName}`,
        onPress: () => {
          closeMenu();
          confirm({
            title: `Block ${displayName}?`,
            message: `You won't see ${displayName}'s Prayer Requests. They won't be told, and you can unblock them in Settings.`,
            confirm: "Block",
            onConfirm: () => void blockAndLeave(),
          });
        },
      },
    ];
  }
  return { actions, problem };
}

function Detail({ request }: { request: PrayerRequest }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { actions, problem } = useActions(request, () => setMenuOpen(false));
  const archived = request.state === "archived";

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
      {menuOpen ? (
        <View testID="prayer-request-actions" style={styles.menu}>
          {actions.map((action) => (
            <Pressable key={action.testID} testID={action.testID} accessibilityRole="menuitem" onPress={action.onPress} style={styles.menuItem}>
              <Text style={action.testID === "action-block" ? styles.destructive : styles.menuText}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.body}>
        <Text testID="prayer-request-status" style={[styles.status, request.state === "answered" && styles.answered]}>
          {statusLine[request.state]}
        </Text>
        <Text testID="prayer-request-requester" style={styles.meta}>
          {authorName(request.requester)} · {timeAgo(request.createdAt)}
        </Text>
        <Text testID="prayer-request-title" style={styles.title}>
          {request.title}
        </Text>
        {request.details ? (
          <Text testID="prayer-request-details" style={styles.details}>
            {request.details}
          </Text>
        ) : null}
        {problem ? (
          <Notice testID="prayer-request-action-error" tone="error">
            {problemMessage(problem)}
          </Notice>
        ) : null}
        {archived ? <Text style={styles.readOnly}>Archived Prayer Requests are read-only.</Text> : null}
      </ScrollView>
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
  menu: { alignSelf: "flex-end", marginRight: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e7e5e4", backgroundColor: "white" },
  menuItem: { paddingHorizontal: 16, paddingVertical: 12 },
  menuText: { color: "#1c1917" },
  destructive: { color: "#dc2626" },
  body: { padding: 16, gap: 8 },
  status: { fontSize: 14, color: "#78716c" },
  answered: { color: "#047857" },
  meta: { fontSize: 12, color: "#a8a29e" },
  title: { fontSize: 24, fontWeight: "700", color: "#1c1917" },
  details: { fontSize: 16, lineHeight: 24, color: "#44403c" },
  readOnly: { marginTop: 16, fontSize: 14, color: "#a8a29e" },
});
