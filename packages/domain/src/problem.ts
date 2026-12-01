import { z } from "zod";
import { ProblemCode, type ProblemStatus, problemStatuses } from "./problem-catalogue.ts";
import { statusTitles } from "./problem-titles.ts";

// A Problem as the API sends it and the client reads it. The codes and
// their statuses are in problem-catalogue.ts.

// One per invalid field: `path` names it, e.g. `limit` or `items.0.name`.
export const FieldError = z.object({
  path: z.string(),
  message: z.string(),
});
export type FieldError = z.infer<typeof FieldError>;

export const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  code: ProblemCode,
  detail: z.string().optional(),
  errors: z.array(FieldError).optional(),
  // retention_change_needs_confirmation only: how many would be deleted.
  deletionCount: z.int().optional(),
});
export type Problem = z.infer<typeof Problem>;

export const problemContentType = "application/problem+json";

export interface ProblemOptions<Code extends ProblemCode> {
  // Defaults to the code's first status.
  status?: ProblemStatus<Code>;
  // Must be safe for the client to read.
  detail?: string;
  errors?: FieldError[];
  deletionCount?: number;
}

// The one way to make a Problem. `type` is about:blank, so `title` is the
// status phrase and `code` carries the meaning (RFC 9457 §4.2.1).
export function problem<Code extends ProblemCode>(code: Code, options: ProblemOptions<Code> = {}): Problem {
  const status: ProblemStatus<ProblemCode> = options.status ?? problemStatuses[code][0];
  return {
    type: "about:blank",
    title: statusTitles[status],
    status,
    code,
    ...(options.detail === undefined ? {} : { detail: options.detail }),
    ...(options.errors === undefined ? {} : { errors: options.errors }),
    ...(options.deletionCount === undefined ? {} : { deletionCount: options.deletionCount }),
  };
}
