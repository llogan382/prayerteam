import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

// Church settings (#35): the retention period, for Church Admins only.
describe("Church settings", () => {
  it("default a new Church to keeping Archived Prayer Requests for 1 year", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { pat: { churchAdmin: true } } });

    const response = await church.as.pat.get("/api/church/settings");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ retentionPeriod: "one_year" });
  });

  it("are for Church Admins only", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });

    expectProblem(await church.as.ann.get("/api/church/settings"), "not_church_admin");
    expectProblem(await church.as.ann.get("/api/church/retention-preview?period=six_months"), "not_church_admin");
    expectProblem(await church.as.ann.put("/api/church/settings", { retentionPeriod: "never" }), "not_church_admin");
  });

  it("change only the Church Admin's own Church", async () => {
    const app = await testApp();
    const ours = await testChurch(app, { members: { pat: { churchAdmin: true } } });
    const theirs = await testChurch(app, { members: { amy: { churchAdmin: true } } });

    expect((await ours.as.pat.put("/api/church/settings", { retentionPeriod: "two_years" })).statusCode).toBe(200);

    expect((await ours.as.pat.get("/api/church/settings")).json()).toEqual({ retentionPeriod: "two_years" });
    expect((await theirs.as.amy.get("/api/church/settings")).json()).toEqual({ retentionPeriod: "one_year" });
  });
});
