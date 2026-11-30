// A Prayer Request's "⋯" actions on the web, against the real API and
// Postgres (#33): the requester's Answered and Archive, and Block for
// everyone else. Each test builds its own Church.
import { cardTitles } from "./support/feed.ts";
import { expect, signInToFeed, test } from "./support/fixtures.ts";

test("the requester marks a request Answered, then Archives and un-archives it", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Ann's request",
  });
  await signInToFeed(page, church.members.ann!);
  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("Active");

  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-mark-answered").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🎉 Answered");

  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-archive").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🗄 Archived");
  await page.getByTestId("prayer-request-menu").click();
  await expect(page.getByTestId("action-mark-answered")).toHaveCount(0);
  await page.getByTestId("action-unarchive").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🎉 Answered");

  await page.getByTestId("prayer-request-back").click();
  await page.getByTestId("tab-answered").click();
  await expect(cardTitles(page)).toHaveText(["Ann's request"]);
  await expect(page.getByTestId("tab-answered")).toHaveText("Answered (1)");
  await expect(page.getByTestId("tab-active")).toHaveText("Active (0)");
});

test("Blocking a Member hides their requests until they're unblocked in Settings", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const team = church.teams.Everyone!;
  const { id } = await fixtures.prayerRequest({
    teamId: team,
    requesterMemberId: church.members.bob!.id,
    title: "Bob's request",
  });
  await fixtures.prayerRequest({ teamId: team, requesterMemberId: church.members.ann!.id, title: "Ann's request" });
  await signInToFeed(page, church.members.ann!);
  await expect(cardTitles(page)).toHaveText(["Ann's request", "Bob's request"]);

  await page.getByTestId(`prayer-request-${id}`).click();
  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-block").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Block Bob?");
  await page.getByTestId("confirm-ok").click();

  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(cardTitles(page)).toHaveText(["Ann's request"]);

  await page.getByTestId("feed-settings").click();
  await page.getByTestId(`unblock-${church.members.bob!.id}`).click();
  await expect(page.getByTestId("settings-blocked-none")).toBeVisible();
  await page.getByTestId("settings-home").click();
  await expect(cardTitles(page)).toHaveText(["Ann's request", "Bob's request"]);
});
