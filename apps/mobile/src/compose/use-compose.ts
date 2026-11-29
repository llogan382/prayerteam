import { NewPrayerRequest, type Problem, type Team } from "@prayerteam/domain";
import { router } from "expo-router";
import { useState } from "react";
import { api } from "../api";
import { refreshAll } from "../prayer";

export type FieldErrors = Partial<Record<keyof NewPrayerRequest, string>>;

// The first message for each field the form shows.
function fieldErrors(issues: { path: string; message: string }[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of issues) {
    if ((path === "title" || path === "details") && !errors[path]) errors[path] = message;
  }
  return errors;
}

// The shared schema, so the app and the API apply the same rules.
function validate(title: string, details: string) {
  const parsed = NewPrayerRequest.safeParse({ title, ...(details.trim() && { details }) });
  if (parsed.success) return { body: parsed.data };
  return { errors: fieldErrors(parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))) };
}

// The compose form: its fields, their errors, and posting to `team`, then
// back to that Team's Active tab.
export function useCompose() {
  const post = api.query.useMutation("post", "/api/teams/{teamId}/prayer-requests");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);

  async function submit(team: Team) {
    const { body, errors: invalid } = validate(title, details);
    setErrors(invalid ?? {});
    if (!body) return;
    setFailed(false);
    try {
      await post.mutateAsync({ params: { path: { teamId: team.id } }, body });
      await refreshAll();
      router.dismissTo({ pathname: "/", params: { team: team.id, tab: "active" } });
    } catch (error) {
      const problem = error as Problem;
      if (problem.code === "validation_failed" && problem.errors) setErrors(fieldErrors(problem.errors));
      else setFailed(true);
    }
  }

  return { title, setTitle, details, setDetails, errors, failed, posting: post.isPending, submit };
}
