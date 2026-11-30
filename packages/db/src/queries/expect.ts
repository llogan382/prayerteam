import { and, or, type SQL, sql } from "drizzle-orm";

// Rows a statement always yields: the row of an insert ... returning or of an
// aggregate, or a row just written and read back. A missing one is a bug, so
// these throw instead of making every caller handle it.
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Expected a row the statement always yields");
  return value;
}

export function one<T>(rows: readonly T[]): T {
  return present(rows[0]);
}

// Drizzle types and() and or() as possibly undefined, which they are only
// when every condition is undefined; then they mean true and false.
export const allOf = (...conditions: Parameters<typeof and>): SQL => and(...conditions) ?? sql`true`;
export const anyOf = (...conditions: Parameters<typeof or>): SQL => or(...conditions) ?? sql`false`;
