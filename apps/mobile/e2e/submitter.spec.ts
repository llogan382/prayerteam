// Posting a Prayer Request for a Submitter on the web (#51): someone who
// emailed the prayer in, named or anonymous.
import { cardTitles } from "./support/feed.ts";
import { expect, signInToFeed, test } from "./support/fixtures.ts";

test("posting for someone who emailed in names them on the card and shows the Requester their email", async ({
  page,
  fixtures,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  await signInToFeed(page, church.members.ann!);

  await page.getByTestId("feed-compose").click();
  await expect(page.getByTestId("compose-submitter-name")).toHaveCount(0);
  await page.getByTestId("compose-for-named").click();
  await page.getByTestId("compose-title").fill("Pray for Ruth's surgery");
  await page.getByTestId("compose-submitter-email").fill("not-an-email");
  await page.getByTestId("compose-submit").click();
  await expect(page.getByTestId("compose-submitter-name-error")).toBeVisible();
  await expect(page.getByTestId("compose-submitter-email-error")).toHaveText("Enter a valid email address.");

  await page.getByTestId("compose-submitter-name").fill("Ruth");
  await page.getByTestId("compose-submitter-email").fill("ruth@example.org");
  await page.getByTestId("compose-submit").click();
  await expect(cardTitles(page)).toHaveText(["Pray for Ruth's surgery"]);
  await expect(page.getByText(/^Ann · for Ruth · /)).toBeVisible();

  await cardTitles(page).first().click();
  await expect(page.getByTestId("prayer-request-submitter-email")).toHaveText("Ruth's email: ruth@example.org");
});

test("a request for an anonymous Submitter shows as for Anonymous, without an email", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "For a family",
    submitter: {},
  });
  await signInToFeed(page, church.members.bob!);
  await expect(page.getByText(/^Ann · for Anonymous · /)).toBeVisible();
  await cardTitles(page).first().click();
  await expect(page.getByTestId("prayer-request-requester")).toHaveText(/^Ann · for Anonymous · /);
  await expect(page.getByTestId("prayer-request-submitter-email")).toHaveCount(0);
});
