import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl } from "./prayer-requests.ts";

// Posting for a Submitter (#51): someone who emailed the prayer in.
describe("posting a Prayer Request for a Submitter", () => {
  async function churchWithTeam() {
    const app = await testApp();
    return testChurch(app, {
      members: { ann: {}, bob: {}, pat: { churchAdmin: true, teams: ["Everyone"] } },
    });
  }

  it("records a named Submitter, showing their email only to the Requester and Church Admins", async () => {
    const church = await churchWithTeam();
    const team = church.teams.Everyone!;
    const response = await church.as.ann.post(feedUrl(team), {
      title: "Pray for Ruth",
      submitter: { kind: "named", name: "  Ruth Field ", email: " ruth@example.org " },
    });
    expect(response.statusCode, response.body).toBe(201);
    const posted = response.json();
    expect(posted.requester).toEqual({ kind: "member", id: church.members.ann.id, displayName: "Ann" });
    expect(posted.isRequester).toBe(true);
    expect(posted.submitter).toEqual({ kind: "named", name: "Ruth Field", email: "ruth@example.org" });

    const url = `/api/prayer-requests/${posted.id}`;
    expect((await church.as.pat.get(url)).json().submitter).toEqual({
      kind: "named",
      name: "Ruth Field",
      email: "ruth@example.org",
    });
    expect((await church.as.bob.get(url)).json().submitter).toEqual({ kind: "named", name: "Ruth Field" });
    expect((await church.as.bob.get(feedUrl(team))).json().items[0].submitter).toEqual({
      kind: "named",
      name: "Ruth Field",
    });
  });

  it("treats an empty email as none", async () => {
    const church = await churchWithTeam();
    const response = await church.as.ann.post(feedUrl(church.teams.Everyone!), {
      title: "Pray for Sam",
      submitter: { kind: "named", name: "Sam", email: "  " },
    });
    expect(response.json().submitter).toEqual({ kind: "named", name: "Sam" });
  });

  it("records an anonymous Submitter", async () => {
    const church = await churchWithTeam();
    const response = await church.as.ann.post(feedUrl(church.teams.Everyone!), {
      title: "Pray for a family",
      submitter: { kind: "anonymous" },
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json().submitter).toEqual({ kind: "anonymous" });
    expect((await church.as.bob.get(feedUrl(church.teams.Everyone!))).json().items[0].submitter).toEqual({
      kind: "anonymous",
    });
  });

  it("lets the Requester manage it as their own", async () => {
    const church = await churchWithTeam();
    const posted = (
      await church.as.ann.post(feedUrl(church.teams.Everyone!), {
        title: "Pray for Ruth",
        submitter: { kind: "named", name: "Ruth" },
      })
    ).json();
    const answered = await church.as.ann.put(`/api/prayer-requests/${posted.id}/answered`);
    expect(answered.statusCode, answered.body).toBe(200);
    expect(answered.json()).toMatchObject({ state: "answered", submitter: { kind: "named", name: "Ruth" } });
    expectProblem(await church.as.bob.put(`/api/prayer-requests/${posted.id}/answered`), "not_found");
  });

  it.each([
    ["a missing name", { kind: "named" }, "submitter.name"],
    ["an empty name", { kind: "named", name: "  " }, "submitter.name"],
    ["an over-long name", { kind: "named", name: "x".repeat(101) }, "submitter.name"],
    ["an invalid email", { kind: "named", name: "Ruth", email: "not-an-email" }, "submitter.email"],
    ["an over-long email", { kind: "named", name: "Ruth", email: `${"x".repeat(250)}@example.org` }, "submitter.email"],
    ["an unknown kind", { kind: "member" }, "submitter.kind"],
  ])("refuses %s with validation_failed naming the field", async (_, submitter, path) => {
    const church = await churchWithTeam();
    const problem = expectProblem(
      await church.as.ann.post(feedUrl(church.teams.Everyone!), { title: "Fine", submitter }),
      "validation_failed",
    );
    expect(problem.errors?.map((error) => error.path)).toEqual([path]);
  });
});
