// Comments on the web (#57): post one, see it in the thread and counted on
// the card, then delete it. Archived requests take no Comments.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Member Comments, the requester reads it, and its author deletes it", async ({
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
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-comments")).toHaveText("💬 0");

  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-thread-empty")).toBeVisible();
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("composer-body-error")).toHaveText("Write your Comment.");
  await page.getByTestId("composer-body").fill("Praying for you, Ann!");
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["Praying for you, Ann!"]);
  await expect(page.getByTestId("composer-body")).toHaveValue("");
  await page.getByTestId("prayer-request-back").click();
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-comments")).toHaveText("💬 1");

  const ann = await otherDevice(browser, baseURL);
  await signInToFeed(ann, church.members.ann!);
  await ann.getByTestId(`prayer-request-${id}`).click();
  await expect(ann.getByTestId("thread-entry-body")).toHaveText(["Praying for you, Ann!"]);
  await expect(ann.getByTestId("thread-entry-author")).toContainText("Bob");
  await expect(ann.getByTestId("thread-entry-delete")).toHaveCount(0);
  await ann.getByTestId("composer-body").fill("Thank you!");
  await ann.getByTestId("composer-post").click();
  await expect(ann.getByTestId("thread-entry-body")).toHaveText(["Praying for you, Ann!", "Thank you!"]);

  await page.getByTestId(`prayer-request-${id}`).click();
  await page.getByTestId("thread-entry-delete").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Delete your Comment?");
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["Thank you!"]);
});

test("an Archived request shows its Comments but takes no more", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Archived",
    archivedAt: new Date(),
  });
  await signInToFeed(page, church.members.bob!);
  await page.goto(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-read-only")).toBeVisible();
  await expect(page.getByTestId("prayer-request-thread-empty")).toBeVisible();
  await expect(page.getByTestId("composer-body")).toHaveCount(0);
});
