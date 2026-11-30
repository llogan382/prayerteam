// Updates on the web (#57): the requester posts one, it stands out in the
// thread and leads the feed card, and they can delete it. Others only
// Comment, and an Archived request takes neither.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("the requester posts an Update, highlighted in the thread and on the card", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Ann's surgery",
  });
  await signInToFeed(page, church.members.ann!);
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-update")).toHaveCount(0);

  await page.getByTestId(`prayer-request-${id}`).click();
  // The requester chooses between an Update, first, and a Comment.
  await expect(page.getByTestId("composer-kind-update")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("composer-body-error")).toHaveText("Write your Update.");
  await page.getByTestId("composer-body").fill("Surgery went well. Home on Friday.");
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["Surgery went well. Home on Friday."]);
  await expect(page.getByTestId("thread-entry-author")).toContainText("UPDATE from");
  await page.getByTestId("composer-kind-comment").click();
  await page.getByTestId("composer-body").fill("Thank you all!");
  await page.getByTestId("composer-post").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText([
    "Surgery went well. Home on Friday.",
    "Thank you all!",
  ]);
  await expect(page.getByTestId("thread-entry-author").nth(1)).not.toContainText("UPDATE");

  const bob = await otherDevice(browser, baseURL);
  await signInToFeed(bob, church.members.bob!);
  const card = bob.getByTestId(`prayer-request-${id}`);
  await expect(card.getByTestId("prayer-request-card-update")).toContainText("Surgery went well. Home on Friday.");
  await expect(card.getByTestId("prayer-request-card-comments")).toHaveText("💬 1");
  await card.click();
  await expect(bob.getByTestId("thread-entry-author").first()).toContainText("UPDATE from");
  // Anyone else only Comments.
  await expect(bob.getByTestId("composer-kind-update")).toHaveCount(0);
  await expect(bob.getByTestId("composer-post")).toHaveText("Post Comment");

  await page.getByTestId("thread-entry-delete").first().click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Delete your Update?");
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["Thank you all!"]);
  await page.getByTestId("prayer-request-back").click();
  await expect(page.getByTestId(`prayer-request-${id}`).getByTestId("prayer-request-card-update")).toHaveCount(0);
});

test("an Archived request shows its Updates but offers its requester no composer", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Archived",
    archivedAt: new Date(),
  });
  await fixtures.update({ prayerRequestId: id, authorMemberId: church.members.ann!.id, body: "All done." });
  await signInToFeed(page, church.members.ann!);
  await page.goto(`/prayer-requests/${id}`);
  await expect(page.getByTestId("thread-entry-body")).toHaveText(["All done."]);
  await expect(page.getByTestId("prayer-request-read-only")).toBeVisible();
  await expect(page.getByTestId("composer-body")).toHaveCount(0);
  await expect(page.getByTestId("thread-entry-delete")).toHaveCount(0);
});
