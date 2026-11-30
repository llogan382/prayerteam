import type { PrayerRequest, Problem } from "@prayerteam/domain";
import { router } from "expo-router";
import { useState } from "react";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { refreshAll } from "../prayer";

export interface Action {
  testID: string;
  label: string;
  onPress: () => void;
}

type Change = () => Promise<unknown>;

// Back to the request's Team, also when the detail was opened by a link
// with nothing to go back to.
export function backToFeed(teamId?: string) {
  router.dismissTo({ pathname: "/", params: teamId ? { team: teamId } : {} });
}

function useMutations(id: string) {
  const path = { params: { path: { id } } };
  const markAnswered = api.query.useMutation("put", "/api/prayer-requests/{id}/answered");
  const unmarkAnswered = api.query.useMutation("delete", "/api/prayer-requests/{id}/answered");
  const archive = api.query.useMutation("put", "/api/prayer-requests/{id}/archived");
  const unarchive = api.query.useMutation("delete", "/api/prayer-requests/{id}/archived");
  const block = api.query.useMutation("put", "/api/blocks/{memberId}");
  return {
    markAnswered: () => markAnswered.mutateAsync(path),
    unmarkAnswered: () => unmarkAnswered.mutateAsync(path),
    archive: () => archive.mutateAsync(path),
    unarchive: () => unarchive.mutateAsync(path),
    block: (memberId: string) => block.mutateAsync({ params: { path: { memberId } } }),
  };
}

// The requester's own actions: Un-archive while Archived, otherwise
// (Un-)mark Answered and Archive.
function requesterActions(
  request: PrayerRequest,
  m: ReturnType<typeof useMutations>,
  action: (testID: string, label: string, change: Change) => Action,
) {
  if (request.state === "archived") return [action("action-unarchive", "Un-archive", m.unarchive)];
  return [
    request.state === "answered"
      ? action("action-unmark-answered", "Un-mark Answered", m.unmarkAnswered)
      : action("action-mark-answered", "Mark Answered", m.markAnswered),
    action("action-archive", "Archive", m.archive),
  ];
}

// The "⋯" menu: Answered and Archive for whoever manages it, or Block for
// anyone else's request. Each action refreshes every screen afterwards; a
// refusal (such as prayer_request_archived) is shown on the detail.
export function useActions(request: PrayerRequest, closeMenu: () => void) {
  const confirm = useConfirm();
  const [problem, setProblem] = useState<Problem>();
  const mutations = useMutations(request.id);

  const run = (change: Change, after?: () => void) => async () => {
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
  const action = (testID: string, label: string, change: Change): Action => ({
    testID,
    label,
    onPress: () => void run(change)(),
  });

  function blockAction(memberId: string, displayName: string): Action {
    const blockAndLeave = run(
      () => mutations.block(memberId),
      () => backToFeed(request.teamId),
    );
    return {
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
    };
  }

  let actions: Action[] = [];
  if (request.canManage) actions = requesterActions(request, mutations, action);
  else if (request.requester.kind === "member")
    actions = [blockAction(request.requester.id, request.requester.displayName)];
  return { actions, problem };
}
