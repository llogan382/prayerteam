// Leaving a Church on the web (#23, slice 1): the Account lands on the
// invitation screen, and teammates see what they wrote as Former member,
// Archived.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Member leaves their Church, and their request stays with the Team as Former member", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ name: "Grace Fellowship", members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Ann's exam",
  });
  await signInToFeed(page, church.members.ann!);

  await page.goto("/settings");
  await page.getByTestId("settings-leave-church").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Leave Grace Fellowship?");
  await expect(page.getByTestId("confirm-dialog")).toContainText("Former member");
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId("no-church")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByTestId("settings-leave-church")).toHaveCount(0);

  const bob = await otherDevice(browser, baseURL);
  await signInToFeed(bob, church.members.bob!);
  await expect(bob.getByTestId(`prayer-request-${id}`)).toHaveCount(0);
  await bob.goto(`/?tab=archived`);
  await expect(bob.getByTestId(`prayer-request-${id}`)).toContainText("Former member");
});
