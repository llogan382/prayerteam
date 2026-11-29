// What a viewer-scoped write returns. A write whose WHERE clause matched no
// row is refused, and a follow-up read, itself viewer-scoped so it can
// never reveal a hidden row, picks the code: not_found, or a specific one
// when the viewer can see the row but may not make this change. The server
// turns a refusal into problem+json in one place (apps/server/src/outcome.ts).
export interface Refused<Code extends string> {
  ok: false;
  code: Code;
}

export type Written<Value, Code extends string = never> = { ok: true; value: Value } | Refused<Code | "not_found">;

export function refused<Code extends string>(code: Code): Refused<Code> {
  return { ok: false, code };
}
