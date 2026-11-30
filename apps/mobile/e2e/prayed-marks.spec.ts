// Prayed Marks on the web (#57): pray, pray again, and see people counted,
// not marks. The requester and Archived requests get no button.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Member prays twice and is counted once; the requester sees who prayed", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Ann's exam",
  });
  await signInToFeed(page, church.members.bob!);
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-prayers")).toHaveText("🙏 0");

  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-prayed-by")).toHaveText("No one has prayed yet.");
  await page.getByTestId("prayer-request-pray").click();
  await expect(page.getByTestId("prayer-request-prayed-by")).toHaveText("Prayed by you.");
  await expect(page.getByTestId("prayer-request-pray")).toHaveText("🙏 Pray again");
  await page.getByTestId("prayer-request-pray").click();
  await expect(page.getByTestId("prayer-request-prayed-by")).toHaveText("Prayed by you.");
  await page.getByTestId("prayer-request-back").click();
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-prayers")).toHaveText("🙏 1");

  const ann = await otherDevice(browser, baseURL);
  await signInToFeed(ann, church.members.ann!);
  await ann.getByTestId(`prayer-request-${id}`).click();
  await expect(ann.getByTestId("prayer-request-prayed-by")).toHaveText("Prayed by Bob.");
  await expect(ann.getByTestId("prayer-request-pray")).toHaveCount(0);
});

test("an Archived request can't be prayed for", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Archived",
    archivedAt: new Date(),
  });
  await signInToFeed(page, church.members.bob!);
  await page.goto(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-prayed-by")).toHaveText("No one has prayed yet.");
  await expect(page.getByTestId("prayer-request-pray")).toHaveCount(0);
});
