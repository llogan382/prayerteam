// The single-page web build behind a host that answers every path with
// index.html, as CloudFront does (ADR 0001, #28): deep links, reloads, browser
// history and unknown URLs.
import { expect, signInToFeed, test } from "./support/fixtures.ts";

test.describe("a Prayer Request's own URL", () => {
  const title = "Ann's exam";
  let path: string;

  test.beforeEach(async ({ page, fixtures }) => {
    const church = await fixtures.church({ members: { ann: {} } });
    const { id } = await fixtures.prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann!.id,
      title,
    });
    path = `/prayer-requests/${id}`;
    await signInToFeed(page, church.members.ann!);
  });

  test("opens on a fresh page load", async ({ page }) => {
    const newTab = await page.context().newPage();
    await newTab.goto(path);
    await expect(newTab.getByTestId("prayer-request-title")).toHaveText(title);
  });

  test("stays open through a reload", async ({ page }) => {
    await page.getByTestId("prayer-request-card-title").filter({ hasText: title }).click();
    await expect(page.getByTestId("prayer-request-title")).toHaveText(title);

    await page.reload();
    await expect(page).toHaveURL(path);
    await expect(page.getByTestId("prayer-request-title")).toHaveText(title);
  });

  test("browser back goes to the feed, and forward comes back", async ({ page }) => {
    await page.getByTestId("prayer-request-card-title").filter({ hasText: title }).click();
    await expect(page.getByTestId("prayer-request-title")).toHaveText(title);

    await page.goBack();
    await expect(page).toHaveURL("/");
    await expect(page.getByTestId("feed")).toBeVisible();
    await expect(page.getByTestId("prayer-request")).toBeHidden();

    await page.goForward();
    await expect(page).toHaveURL(path);
    await expect(page.getByTestId("prayer-request-title")).toHaveText(title);
  });
});

test("an unknown URL shows the not-found screen, and its link goes home", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  await signInToFeed(page, church.members.ann!);

  await page.goto("/no-such-page/at-all");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.getByTestId("not-found-home").click();
  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("signed out, the not-found screen's link goes to sign-in", async ({ page }) => {
  await page.goto("/no-such-page/at-all");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.getByTestId("not-found-home").click();
  await expect(page.getByTestId("sign-in-email")).toBeVisible();
});
