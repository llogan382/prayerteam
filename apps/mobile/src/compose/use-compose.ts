import type { Problem, Team } from "@prayerteam/domain";
import { router } from "expo-router";
import { useState } from "react";
import { api } from "../api";
import { askForPushAfterAction } from "../notifications/push";
import { refreshAll } from "../prayer";
import { type FieldErrors, type ForWhom, fieldErrors, validate } from "./draft";

// The compose form: its fields, their errors, and posting to `team`, then
// back to that Team's Active tab.
export function useCompose() {
  const post = api.query.useMutation("post", "/api/teams/{teamId}/prayer-requests");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [forWhom, setForWhom] = useState<ForWhom>("me");
  const [submitterName, setSubmitterName] = useState("");
  const [submitterEmail, setSubmitterEmail] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);

  async function submit(team: Team) {
    const { body, errors: invalid } = validate({ title, details, forWhom, submitterName, submitterEmail });
    setErrors(invalid ?? {});
    if (!body) return;
    setFailed(false);
    try {
      await post.mutateAsync({ params: { path: { teamId: team.id } }, body });
      await refreshAll();
      // A first post is a good moment to ask for push (#22).
      askForPushAfterAction();
      router.dismissTo({ pathname: "/", params: { team: team.id, tab: "active" } });
    } catch (error) {
      const problem = error as Problem;
      if (problem.code === "validation_failed" && problem.errors) setErrors(fieldErrors(problem.errors));
      else setFailed(true);
    }
  }

  return {
    title,
    setTitle,
    details,
    setDetails,
    forWhom,
    setForWhom,
    submitterName,
    setSubmitterName,
    submitterEmail,
    setSubmitterEmail,
    errors,
    failed,
    posting: post.isPending,
    submit,
  };
}
