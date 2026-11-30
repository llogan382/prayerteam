// The Team feed and posting on the web, against the real API and Postgres
// (#33). Each test builds its own Church. Requester actions and Blocks are
// in prayer-request-actions.spec.ts.
import { cardTitles } from "./support/feed.ts";
import { expect, signIn, signInToFeed, test } from "./support/fixtures.ts";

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
  await fixtures.prayerRequest({
    teamId: church.teams.Youth!,
    requesterMemberId: church.members.ann!.id,
    title: "An older one",
  });
  await signInToFeed(page, church.members.ann!);

  await page.getByTestId("feed-compose").click();
  await expect(page.getByTestId("compose-visibility")).toHaveText(
    "Visible to members of Everyone and your Church Admins",
  );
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

test("a Church Admin can read a Team they aren't in, but not post to it", async ({ page, fixtures }) => {
  const church = await fixtures.church({
    teams: ["Youth"],
    members: { pat: { churchAdmin: true, teams: ["Everyone"] }, ben: { teams: ["Youth"] } },
  });
  await fixtures.prayerRequest({
    teamId: church.teams.Youth!,
    requesterMemberId: church.members.ben!.id,
    title: "Ben's request",
  });
  await signInToFeed(page, church.members.pat!);

  await page.getByTestId(`team-switcher-${church.teams.Youth}`).click();
  await expect(cardTitles(page)).toHaveText(["Ben's request"]);

  await page.getByTestId("feed-compose").click();
  await expect(page.getByTestId(`compose-team-${church.teams.Everyone}`)).toBeVisible();
  await expect(page.getByTestId(`compose-team-${church.teams.Youth}`)).toHaveCount(0);
});

test("a link to another Team's request shows not found", async ({ page, fixtures }) => {
  const church = await fixtures.church({ teams: ["Youth"], members: { ann: {}, ben: { teams: ["Youth"] } } });
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Youth!,
    requesterMemberId: church.members.ben!.id,
    title: "Hidden",
  });
  await signInToFeed(page, church.members.ann!);
  await page.goto(`/prayer-requests/${id}`);
  await expect(page.getByTestId("prayer-request-not-found")).toBeVisible();
  await expect(page.getByText("Hidden")).toHaveCount(0);
});

test("an Account with no Church sees the invitation screen", async ({ page, account }) => {
  await signIn(page, account.email, account.password);
  await expect(page.getByTestId("no-church")).toBeVisible();
  await page.goto(`/prayer-requests/${crypto.randomUUID()}`);
  await expect(page.getByTestId("no-church")).toBeVisible();
});

// The refresh control has a web variant (src/feed/refresh.web.tsx, #26):
// native pulls to refresh, the web has a Refresh row above the cards.
test("the web feed has a Refresh row that loads new Prayer Requests", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: { teams: ["Everyone"] } } });
  const ann = church.members.ann!;
  await fixtures.prayerRequest({ teamId: church.teams.Everyone!, requesterMemberId: ann.id, title: "First" });
  await signInToFeed(page, ann);
  await expect(cardTitles(page)).toHaveText(["First"]);

  await fixtures.prayerRequest({ teamId: church.teams.Everyone!, requesterMemberId: ann.id, title: "Second" });
  await expect(page.getByTestId("feed-refresh")).toHaveText("↻ Refresh");
  await page.getByTestId("feed-refresh").click();
  await expect(cardTitles(page)).toHaveText(["Second", "First"]);
});
