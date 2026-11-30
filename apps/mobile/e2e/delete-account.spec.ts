// Delete my Account on the web (#23, slice 5): from Settings, and on the
// public deletion page, which signs the person in first.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Member deletes their Account from Settings, and their request stays as Former member", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const ann = church.members.ann!;
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: ann.id,
    title: "My exam",
  });
  await signInToFeed(page, ann);

  await page.goto("/settings");
  await page.getByTestId("settings-delete-account").click();
  await expect(page.getByTestId("delete-account-kept")).toContainText("Former member");
  await expect(page.getByTestId("delete-account-content")).not.toBeChecked();
  await page.getByTestId("delete-account-password").fill("not my password");
  await page.getByTestId("delete-account-submit").click();
  await expect(page.getByTestId("delete-account-error")).toHaveText("That password is incorrect.");
  await page.getByTestId("delete-account-password").fill(ann.password);
  await page.getByTestId("delete-account-submit").click();
  await expect(page.getByTestId("delete-account-done")).toBeVisible();
  await expect(page.getByTestId("signed-out-notice")).toHaveCount(0);

  const bob = await otherDevice(browser, baseURL);
  await signInToFeed(bob, church.members.bob!);
  await bob.goto("/?tab=archived");
  await expect(bob.getByTestId(`prayer-request-${id}`)).toContainText("Former member");
});

test("the public deletion page signs them in first, and full delete removes their request", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const ann = church.members.ann!;
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: ann.id,
    title: "My exam",
  });

  await page.goto("/delete-account");
  await expect(page.getByTestId("delete-account-sign-in-first")).toBeVisible();
  await page.getByTestId("delete-account-sign-in-email").fill(ann.email);
  await page.getByTestId("delete-account-sign-in-password").fill(ann.password);
  await page.getByTestId("delete-account-sign-in-submit").click();
  await page.getByTestId("delete-account-content").click();
  await expect(page.getByTestId("delete-account-content-warning")).toBeVisible();
  await page.getByTestId("delete-account-password").fill(ann.password);
  await page.getByTestId("delete-account-submit").click();
  await expect(page.getByTestId("delete-account-done")).toBeVisible();

  const bob = await otherDevice(browser, baseURL);
  await signInToFeed(bob, church.members.bob!);
  await expect(bob.getByTestId("feed")).toBeVisible();
  await bob.goto("/?tab=archived");
  await expect(bob.getByTestId(`prayer-request-${id}`)).toHaveCount(0);
  await bob.goto("/?tab=active");
  await expect(bob.getByTestId(`prayer-request-${id}`)).toHaveCount(0);

  await page.goto("/sign-in");
  await page.getByTestId("sign-in-email").fill(ann.email);
  await page.getByTestId("sign-in-password").fill(ann.password);
  await page.getByTestId("sign-in-submit").click();
  await expect(page.getByTestId("sign-in-error")).toBeVisible();
});
