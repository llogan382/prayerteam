import { NewPrayerRequest } from "@prayerteam/domain";

// The compose form's fields and how they become a NewPrayerRequest.

// Who the request is for (#51): the Member posting it, a named Submitter,
// or an anonymous one.
export type ForWhom = "me" | "named" | "anonymous";

const fields = ["title", "details", "submitterName", "submitterEmail"] as const;
type Field = (typeof fields)[number];
export type FieldErrors = Partial<Record<Field, string>>;

// Where each form field's errors come from, in the schema and the API.
const fieldOfPath: Record<string, Field> = {
  title: "title",
  details: "details",
  "submitter.name": "submitterName",
  "submitter.email": "submitterEmail",
};

// The first message for each field the form shows.
export function fieldErrors(issues: { path: string; message: string }[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of issues) {
    const field = fieldOfPath[path];
    if (field && !errors[field]) errors[field] = message;
  }
  return errors;
}

export interface Draft {
  title: string;
  details: string;
  forWhom: ForWhom;
  submitterName: string;
  submitterEmail: string;
}

function submitterOf(draft: Draft) {
  if (draft.forWhom === "anonymous") return { kind: "anonymous" as const };
  if (draft.forWhom === "named") {
    return {
      kind: "named" as const,
      name: draft.submitterName,
      ...(draft.submitterEmail.trim() && { email: draft.submitterEmail }),
    };
  }
  return undefined;
}

// The shared schema, so the app and the API apply the same rules.
export function validate(draft: Draft) {
  const submitter = submitterOf(draft);
  const parsed = NewPrayerRequest.safeParse({
    title: draft.title,
    ...(draft.details.trim() && { details: draft.details }),
    ...(submitter && { submitter }),
  });
  if (parsed.success) return { body: parsed.data };
  return {
    errors: fieldErrors(parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))),
  };
}
