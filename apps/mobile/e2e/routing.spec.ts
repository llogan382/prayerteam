// The single-page web build behind a host that sends every path to
// index.html, as CloudFront does (#28): deep links, reloads, browser history
// and unknown URLs.
import { cardTitles } from "./support/feed.ts";
import { type FixtureBuilder, expect, signInToFeed, test } from "./support/fixtures.ts";

async function churchWithOneRequest(fixtures: FixtureBuilder) {
  const church = await fixtures.church({ members: { ann: { teams: ["Everyone"] } } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "For the deep link",
  });
  return { ann: church.members.ann!, id };
}

test("a Prayer Request's link opens it on a fresh page load, and a reload stays there", async ({ page, fixtures }) => {
  const { ann, id } = await churchWithOneRequest(fixtures);
  await signInToFeed(page, ann);

  const fresh = await page.context().newPage();
  await fresh.goto(`/prayer-requests/${id}`);
  await expect(fresh.getByTestId("prayer-request-title")).toHaveText("For the deep link");

  await fresh.reload();
  await expect(fresh).toHaveURL(`/prayer-requests/${id}`);
  await expect(fresh.getByTestId("prayer-request-title")).toHaveText("For the deep link");
});

test("the browser's back and forward buttons move between the feed and a Prayer Request", async ({
  page,
  fixtures,
}) => {
  const { ann, id } = await churchWithOneRequest(fixtures);
  await signInToFeed(page, ann);

  await cardTitles(page).getByText("For the deep link").click();
  await expect(page).toHaveURL(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-title")).toHaveText("For the deep link");

  await page.goBack();
  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(page.getByTestId("prayer-request")).toBeHidden();

  await page.goForward();
  await expect(page).toHaveURL(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-title")).toHaveText("For the deep link");
});

test("an unknown URL shows the not-found screen, and its link goes home", async ({ page, fixtures }) => {
  const { ann } = await churchWithOneRequest(fixtures);
  await signInToFeed(page, ann);

  await page.goto("/no/such/page");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.getByTestId("not-found-home").click();
  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("a signed-out visitor at an unknown URL also gets the not-found screen", async ({ page }) => {
  await page.goto("/no/such/page");
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.getByTestId("not-found-home").click();
  await expect(page.getByTestId("sign-in-tagline")).toBeVisible();
});
