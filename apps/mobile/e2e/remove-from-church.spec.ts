// Removal from the Church on the web (#23, slice 3): a Church Admin
// removes a Member, who is signed out at once; the address can't be
// invited back until the bar is lifted under Removed Members.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Church Admin removes a Member, then lifts the bar so they can be invited again", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ name: "Grace Fellowship", members: { pat: { churchAdmin: true }, bob: {} } });
  const bob = church.members.bob!;
  const bobsDevice = await otherDevice(browser, baseURL);
  await signInToFeed(bobsDevice, bob);
  await signInToFeed(page, church.members.pat!);

  await page.goto("/settings");
  await page.getByTestId("settings-members").click();
  await expect(page.getByTestId(`member-${church.members.pat!.id}`)).toContainText("Church Admin");
  await expect(page.getByTestId(`member-remove-${church.members.pat!.id}`)).toHaveCount(0);
  await page.getByTestId(`member-remove-${bob.id}`).click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Remove Bob from Grace Fellowship?");
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId(`member-${bob.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`removed-${bob.email}`)).toContainText("by Pat");

  // Bob's device learns on its next API request.
  await bobsDevice.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(bobsDevice.getByTestId("signed-out-notice")).toBeVisible();

  await page.goto("/invites");
  await page.getByTestId("invites-email").fill(bob.email);
  await page.getByTestId("invites-send").click();
  await expect(page.getByTestId("invites-send-error")).toContainText("Lift the bar under Members");

  await page.goto("/members");
  await page.getByTestId(`removed-lift-${bob.email}`).click();
  await expect(page.getByTestId("removed-none")).toBeVisible();
  await page.goto("/invites");
  await page.getByTestId("invites-email").fill(bob.email);
  await page.getByTestId("invites-send").click();
  await expect(page.getByTestId("invites-send-success")).toBeVisible();
});
