// A Team's Weekly Summary on the web (#52): a Church Admin opens it from the
// Team header, copies it and downloads it. Other Members never see it.
import { expect, signInToFeed, test } from "./support/fixtures.ts";

test("a Church Admin opens a Team's Weekly Summary, copies it and downloads it", async ({
  page,
  fixtures,
  context,
  browserName,
}) => {
  const church = await fixtures.church({ members: { ann: {}, pat: { churchAdmin: true } } });
  const teamId = church.teams.Everyone!;
  await fixtures.prayerRequest({
    teamId,
    requesterMemberId: church.members.ann!.id,
    title: "Pray for Ruth's surgery",
    submitter: { name: "Ruth" },
  });
  await signInToFeed(page, church.members.pat!);

  await page.getByTestId("feed-weekly-summary").click();
  const text = page.getByTestId("weekly-summary-text");
  await expect(text).toContainText("Weekly Summary: Everyone, Grace Fellowship");
  await expect(text).toContainText("Pray for Ruth's surgery\nPosted by Ann for Ruth on");

  // Only Chromium lets a test grant clipboard access and read it back.
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("weekly-summary-copy").click();
  await expect(page.getByTestId("weekly-summary-copied")).toHaveText("Copied. Paste it into an email or a message.");
  if (browserName === "chromium") {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Posted by Ann for Ruth on");
  }

  const download = page.waitForEvent("download");
  await page.getByTestId("weekly-summary-download").click();
  expect((await download).suggestedFilename()).toMatch(/^everyone-weekly-summary-\d{4}-\d{2}-\d{2}\.txt$/);
});

test("a Member who isn't a Church Admin has no Weekly Summary", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  await signInToFeed(page, church.members.ann!);
  await expect(page.getByTestId("feed-settings")).toBeVisible();
  await expect(page.getByTestId("feed-weekly-summary")).toHaveCount(0);

  await page.goto(`/weekly-summary?team=${church.teams.Everyone!}`);
  await expect(page.getByTestId("weekly-summary-not-admin")).toBeVisible();
});
