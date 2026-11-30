import type { MeResponse } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { fixtures } from "./app.ts";
import { comment } from "./comments.ts";
import { viewInvite } from "./invites.ts";
import { churchWithAnn, detail, leave } from "./leave-church.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";

describe("leaving the Church: their Account", () => {
  it("keeps the Account signed in, with no Church, and ends the Church Admin role", async () => {
    const { church, everyone } = await churchWithAnn();
    expect((await leave(church.as.pat)).statusCode).toBe(204);
    const me: MeResponse = (await church.as.pat.get("/api/me")).json();
    expect(me.member).toBeNull();
    expectProblem(await church.as.pat.get(feedUrl(everyone)), "not_a_member");
    expectProblem(await leave(church.as.pat), "not_a_member");
  });

  it("keeps Blocks on them hiding their content, and drops the Blocks they placed", async () => {
    const { app, church, everyone, request } = await churchWithAnn();
    const bobs = await post(church.as.bob, everyone, "Bob's job");
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    await church.as.ann.put(`/api/blocks/${church.members.cat.id}`);
    await comment(church.as.ann, bobs.id, "From Ann");
    await leave(church.as.ann);

    expectProblem(await church.as.bob.get(`/api/prayer-requests/${request.id}`), "not_found");
    expect((await detail(church.as.bob, bobs.id)).commentCount).toBe(0);
    expect((await detail(church.as.cat, bobs.id)).commentCount).toBe(1);
    // Nobody can Block the departed row.
    expectProblem(await church.as.cat.put(`/api/blocks/${church.members.ann.id}`), "cannot_block");

    const token = await fixtures(app).emailInvite(church, { email: church.members.ann.email });
    await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`);
    expect((await church.as.ann.get("/api/blocks")).json().items).toEqual([]);
  });

  it("cancels the Email Invites they sent", async () => {
    const { app, church } = await churchWithAnn();
    const token = await fixtures(app).emailInvite(church, {
      email: "zed@example.org",
      senderMemberId: church.members.pat.id,
    });
    await leave(church.as.pat);
    expectProblem(await viewInvite(app, token), "invite_cancelled");
  });

  it("lets them rejoin as a new Member, never linked to their old content", async () => {
    const { app, church, everyone, request } = await churchWithAnn();
    await leave(church.as.ann);
    const token = await fixtures(app).emailInvite(church, { email: church.members.ann.email });
    expect((await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`)).statusCode).toBe(200);
    const me: MeResponse = (await church.as.ann.get("/api/me")).json();
    expect(me.member?.id).not.toBe(church.members.ann.id);
    expect(await detail(church.as.ann, request.id)).toMatchObject({
      isRequester: false,
      requester: { kind: "former_member" },
    });
    expect((await church.as.ann.get(feedUrl(everyone, "?tab=archived"))).statusCode).toBe(200);
  });
});
