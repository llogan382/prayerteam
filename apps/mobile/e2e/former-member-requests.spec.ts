// A Former member's request for a Submitter on the web (#23, slice 2; ADR
// 0006): a Church Admin posts its Updates and marks it Answered, and a
// teammate only Comments.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Church Admin manages a Former member's request for a Submitter", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { pat: { churchAdmin: true }, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: null,
    title: "Ruth's surgery",
    submitter: { name: "Ruth" },
  });
  await signInToFeed(page, church.members.pat!);
  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-requester")).toContainText("Former member · for Ruth");

  await expect(page.getByTestId("composer-kind-update")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("composer-body").fill("Ruth is home and resting.");
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["Ruth is home and resting."]);
  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-mark-answered").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🎉 Answered");

  const bob = await otherDevice(browser, baseURL);
  await signInToFeed(bob, church.members.bob!);
  await bob.goto("/?tab=answered");
  await bob.getByTestId(`prayer-request-${id}`).click();
  await expect(bob.getByTestId("thread-entry-author").first()).toContainText("UPDATE from");
  await expect(bob.getByTestId("composer-kind-update")).toHaveCount(0);
  // No actions for a teammate, and nobody to Block.
  await expect(bob.getByTestId("prayer-request-menu")).toHaveCount(0);
});
