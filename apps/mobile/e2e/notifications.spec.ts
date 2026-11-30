// Notifications on the web (#22): Follow a request, hear about a Comment
// through the bell and the list, open it, and change the settings. The web
// has no push; the list is the same as on mobile.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a follower hears about a Comment through the bell, opens it, and unfollows", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.bob!.id,
    title: "Bob's interview",
  });
  await signInToFeed(page, church.members.bob!);
  await expect(page.getByTestId("notifications-unread-count")).toHaveCount(0);
  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-following")).toHaveText("You're not following this request");
  await page.getByTestId("prayer-request-follow").click();
  await expect(page.getByTestId("prayer-request-following")).toHaveText("You're following this request");

  const ann = await otherDevice(browser, baseURL);
  await signInToFeed(ann, church.members.ann!);
  await ann.goto(`/prayer-requests/${id}`);
  await ann.getByTestId("composer-body").fill("Praying it goes well");
  await ann.getByTestId("composer-post").click();
  await expect(ann.getByTestId("thread-entry-body")).toHaveText(["Praying it goes well"]);

  // No realtime: the count refreshes when the app is opened again.
  await page.goto("/");
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("notifications-unread-count")).toHaveText("1", { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.getByTestId("feed-notifications").click();
  await expect(page.getByTestId("notification-text")).toHaveText(["Ann commented on a prayer request in Everyone"]);
  await expect(page.getByTestId("notification-snippet")).toHaveText(["Praying it goes well"]);
  await page.getByTestId("notification-text").click();
  await expect(page.getByTestId("prayer-request-title")).toHaveText("Bob's interview");
  await page.getByTestId("prayer-request-follow").click();
  await expect(page.getByTestId("prayer-request-following")).toHaveText("You're not following this request");
  await page.getByTestId("prayer-request-back").click();
  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(page.getByTestId("notifications-unread-count")).toHaveCount(0);
});

test("the settings screen turns push off by switch and by Team", async ({ page, fixtures }) => {
  const church = await fixtures.church({ teams: ["Youth"], members: { bob: { teams: ["Everyone", "Youth"] } } });
  await signInToFeed(page, church.members.bob!);
  await page.getByTestId("feed-settings").click();
  await page.getByTestId("settings-notifications").click();
  const followed = page.getByRole("switch", { name: "Activity on requests I follow" });
  const youth = page.getByRole("switch", { name: "Youth" });
  await expect(followed).toBeChecked();
  await expect(youth).toBeChecked();
  // Both flips land in one saved state, so wait for it before reloading.
  const savedBoth = page.waitForResponse((response) => {
    const request = response.request();
    if (request.method() !== "PUT" || !response.url().endsWith("/api/me/notification-settings")) return false;
    const body = request.postDataJSON() as { push: { followedActivity: boolean }; mutedTeamIds: string[] };
    return !body.push.followedActivity && body.mutedTeamIds.length === 1;
  });
  await followed.click();
  await youth.click();
  await expect(followed).not.toBeChecked();
  await savedBoth;
  await page.reload();
  await expect(page.getByRole("switch", { name: "Activity on requests I follow" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Youth" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Everyone" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "New Prayer Requests" })).toBeChecked();
});
