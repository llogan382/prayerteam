// Removal from one Team on the web (#23, slice 4): a Church Admin removes a
// Member from a Team; what they wrote there reads as Former member, and
// their last Team can't be removed.
import { expect, otherDevice, signInToFeed, test } from "./support/fixtures.ts";

test("a Church Admin removes a Member from one Team, and their request there turns Former member", async ({
  page,
  fixtures,
  browser,
  baseURL,
}) => {
  const church = await fixtures.church({
    name: "Grace Fellowship",
    teams: ["Youth"],
    members: { pat: { churchAdmin: true }, ann: { teams: ["Everyone", "Youth"] }, cat: { teams: ["Youth"] } },
  });
  const ann = church.members.ann!;
  const youth = church.teams.Youth!;
  const { id } = await fixtures.prayerRequest({ teamId: youth, requesterMemberId: ann.id, title: "Youth camp" });
  await signInToFeed(page, church.members.pat!);

  await page.goto("/members");
  await expect(page.getByTestId(`member-teams-${ann.id}`)).toContainText("Youth");
  // Cat's only Team stays.
  await expect(page.getByTestId(`member-remove-team-${church.members.cat!.id}-${youth}`)).toHaveCount(0);
  await page.getByTestId(`member-remove-team-${ann.id}-${youth}`).click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("Remove Ann from Youth?");
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId(`member-teams-${ann.id}`)).not.toContainText("Youth");
  await expect(page.getByTestId(`member-remove-team-${ann.id}-${church.teams.Everyone}`)).toHaveCount(0);

  const cat = await otherDevice(browser, baseURL);
  await signInToFeed(cat, church.members.cat!);
  await cat.goto("/?tab=archived");
  await expect(cat.getByTestId(`prayer-request-${id}`)).toContainText("Former member");

  const annsDevice = await otherDevice(browser, baseURL);
  await signInToFeed(annsDevice, ann);
  await expect(annsDevice.getByTestId(`team-switcher-${youth}`)).toHaveCount(0);
});
