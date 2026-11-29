import type { Written } from "@prayerteam/db";
import type { ProblemCode } from "@prayerteam/domain";
import { ProblemError } from "./problems.ts";

// The one place a viewer-scoped write's refusal becomes problem+json, so
// every route maps outcomes the same way (#33).
export function written<Value, Code extends ProblemCode>(outcome: Written<Value, Code>): Value {
  if (outcome.ok) return outcome.value;
  throw new ProblemError(outcome.code);
}

// A viewer-scoped read's miss: missing and hidden are both not_found.
export function found<Value>(value: Value | null): Value {
  if (value === null) throw new ProblemError("not_found");
  return value;
}
