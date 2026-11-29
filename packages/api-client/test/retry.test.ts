import { problem } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { retryUnlessClientError } from "../src/index.ts";

describe("retryUnlessClientError", () => {
  it("never retries a 4xx problem", () => {
    expect(retryUnlessClientError(0, problem("unauthenticated"))).toBe(false);
  });

  it.each([
    ["a 5xx problem", problem("internal_error", { status: 503 })],
    ["anything else", new Error("boom")],
  ])("retries %s twice", (_, error) => {
    expect([0, 1, 2].map((failures) => retryUnlessClientError(failures, error))).toEqual([true, true, false]);
  });
});
