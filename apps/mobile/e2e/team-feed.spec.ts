// The Team feed, Prayer Requests and Blocks on the web, against the real
// API and Postgres (#33). Each test builds its own Church.
import type { Page } from "@playwright/test";
import { expect, signInToFeed, test } from "./support/fixtures.ts";

const cardTitles = (page: Page) => page.getByTestId("feed-cards").getByTestId("prayer-request-card-title");

test("a Member sees only their Teams, and switching Teams changes the list", async ({ page, fixtures }) => {
  const church = await fixtures.church({
    teams: ["Youth", "Choir"],
    members: { ann: { teams: ["Everyone", "Youth"] }, bob: { teams: ["Everyone", "Youth", "Choir"] } },
  });
  const { ann, bob } = church.members;
  await fixtures.prayerRequest({ teamId: church.teams.Everyone!, requesterMemberId: bob!.id, title: "For everyone" });
  await fixtures.prayerRequest({ teamId: church.teams.Youth!, requesterMemberId: bob!.id, title: "For the youth" });
  await fixtures.prayerRequest({ teamId: church.teams.Choir!, requesterMemberId: bob!.id, title: "For the choir" });

  await signInToFeed(page, ann!);
  await expect(page.getByTestId("feed-team-name")).toHaveText("Everyone");
  await expect(page.getByTestId(`team-switcher-${church.teams.Choir}`)).toHaveCount(0);
  await expect(cardTitles(page)).toHaveText(["For everyone"]);
  await expect(page.getByTestId("tab-active")).toHaveText("Active (1)");
  await expect(page.getByTestId("tab-answered")).toHaveText("Answered (0)");
  await expect(page.getByTestId("tab-archived")).toHaveText("Archived (0)");

  await page.getByTestId(`team-switcher-${church.teams.Youth}`).click();
  await expect(page.getByTestId("feed-team-name")).toHaveText("Youth");
  await expect(cardTitles(page)).toHaveText(["For the youth"]);
});

test("posting from the + button shows who will see it, then the request tops Active", async ({ page, fixtures }) => {
  const church = await fixtures.church({ teams: ["Youth"], members: { ann: { teams: ["Everyone", "Youth"] } } });
  await fixtures.prayerRequest({ teamId: church.teams.Youth!, requesterMemberId: church.members.ann!.id, title: "An older one" });
  await signInToFeed(page, church.members.ann!);

  await page.getByTestId("feed-compose").click();
  await expect(page.getByTestId("compose-visibility")).toHaveText("Visible to members of Everyone and your Church Admins");
  await page.getByTestId(`compose-team-${church.teams.Youth}`).click();
  await expect(page.getByTestId("compose-visibility")).toHaveText("Visible to members of Youth and your Church Admins");

  await page.getByTestId("compose-submit").click();
  await expect(page.getByTestId("compose-title-error")).toBeVisible();

  await page.getByTestId("compose-title").fill("Pray for the retreat");
  await page.getByTestId("compose-details").fill("Placeholder details.");
  await page.getByTestId("compose-submit").click();
  await expect(page.getByTestId("feed-team-name")).toHaveText("Youth");
  await expect(cardTitles(page)).toHaveText(["Pray for the retreat", "An older one"]);
});

test("the requester marks a request Answered, then Archives and un-archives it", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Ann's request",
  });
  await signInToFeed(page, church.members.ann!);
  await page.getByTestId(`prayer-request-${id}`).click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("Active");

  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-mark-answered").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🎉 Answered");

  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-archive").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🗄 Archived");
  await page.getByTestId("prayer-request-menu").click();
  await expect(page.getByTestId("action-mark-answered")).toHaveCount(0);
  await page.getByTestId("action-unarchive").click();
  await expect(page.getByTestId("prayer-request-status")).toHaveText("🎉 Answered");

  await page.getByTestId("prayer-request-back").click();
  await page.getByTestId("tab-answered").click();
  await expect(cardTitles(page)).toHaveText(["Ann's request"]);
  await expect(page.getByTestId("tab-answered")).toHaveText("Answered (1)");
  await expect(page.getByTestId("tab-active")).toHaveText("Active (0)");
});

test("Blocking a Member hides their requests until they're unblocked in Settings", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {}, bob: {} } });
  const team = church.teams.Everyone!;
  const { id } = await fixtures.prayerRequest({ teamId: team, requesterMemberId: church.members.bob!.id, title: "Bob's request" });
  await fixtures.prayerRequest({ teamId: team, requesterMemberId: church.members.ann!.id, title: "Ann's request" });
  await signInToFeed(page, church.members.ann!);
  await expect(cardTitles(page)).toHaveText(["Ann's request", "Bob's request"]);

  await page.getByTestId(`prayer-request-${id}`).click();
  await page.getByTestId("prayer-request-menu").click();
  await page.getByTestId("action-block").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Block Bob?");
  await page.getByTestId("confirm-ok").click();

  await expect(page.getByTestId("feed")).toBeVisible();
  await expect(cardTitles(page)).toHaveText(["Ann's request"]);

  await page.getByTestId("feed-settings").click();
  await page.getByTestId(`unblock-${church.members.bob!.id}`).click();
  await expect(page.getByTestId("settings-blocked-none")).toBeVisible();
  await page.getByTestId("settings-home").click();
  await expect(cardTitles(page)).toHaveText(["Ann's request", "Bob's request"]);
});

test("a Church Admin can read a Team they aren't in, but not post to it", async ({ page, fixtures }) => {
  const church = await fixtures.church({
    teams: ["Youth"],
    members: { pat: { churchAdmin: true, teams: ["Everyone"] }, ben: { teams: ["Youth"] } },
  });
  await fixtures.prayerRequest({ teamId: church.teams.Youth!, requesterMemberId: church.members.ben!.id, title: "Ben's request" });
  await signInToFeed(page, church.members.pat!);

  await page.getByTestId(`team-switcher-${church.teams.Youth}`).click();
  await expect(cardTitles(page)).toHaveText(["Ben's request"]);

  await page.getByTestId("feed-compose").click();
  await expect(page.getByTestId(`compose-team-${church.teams.Everyone}`)).toBeVisible();
  await expect(page.getByTestId(`compose-team-${church.teams.Youth}`)).toHaveCount(0);
});

test("a link to another Team's request shows not found", async ({ page, fixtures }) => {
  const church = await fixtures.church({ teams: ["Youth"], members: { ann: {}, ben: { teams: ["Youth"] } } });
  const { id } = await fixtures.prayerRequest({ teamId: church.teams.Youth!, requesterMemberId: church.members.ben!.id, title: "Hidden" });
  await signInToFeed(page, church.members.ann!);
  await page.goto(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-not-found")).toBeVisible();
  await expect(page.getByText("Hidden")).toHaveCount(0);
});

test("an Account with no Church sees the invitation screen", async ({ page, account }) => {
  await page.goto("/sign-in");
  await page.getByTestId("sign-in-email").fill(account.email);
  await page.getByTestId("sign-in-password").fill(account.password);
  await page.getByTestId("sign-in-submit").click();
  await expect(page.getByTestId("no-church")).toBeVisible();
  await page.goto(`/prayer-requests/${crypto.randomUUID()}`);
  await expect(page.getByTestId("no-church")).toBeVisible();
});
