// Retention of Archived Prayer Requests on the web (#35, ADR 0008): a
// Church Admin sets the period, confirming a shortening that deletes, and
// the requester sees when their Archived request will be deleted.
import { expect, signInToFeed, test } from "./support/fixtures.ts";

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

test("a Church Admin lengthens the period without a confirm", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { pat: { churchAdmin: true } } });
  await signInToFeed(page, church.members.pat!);
  await page.goto("/settings");
  await page.getByTestId("settings-church").click();

  await expect(page.getByTestId("retention-one_year")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("retention-two_years").click();
  await expect(page.getByTestId("retention-two_years")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
});

test("shortening the period confirms the count first, and cancelling keeps it", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { pat: { churchAdmin: true }, ann: {} } });
  for (const days of [200, 250]) {
    await fixtures.prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann!.id,
      title: `Archived ${days} days ago`,
      archivedAt: daysAgo(days),
    });
  }
  await signInToFeed(page, church.members.pat!);
  await page.goto("/church-settings");

  await page.getByTestId("retention-six_months").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText(
    "2 Archived Prayer Requests will be permanently deleted within a day.",
  );
  await page.getByTestId("confirm-cancel").click();
  await expect(page.getByTestId("retention-one_year")).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.getByTestId("retention-one_year")).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("retention-six_months").click();
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId("retention-six_months")).toHaveAttribute("aria-checked", "true");
});

test("the requester sees the deletion date; a teammate doesn't, nor anyone once it's Never", async ({
  page,
  fixtures,
  otherDevice,
}) => {
  const church = await fixtures.church({ members: { pat: { churchAdmin: true }, ann: {}, bob: {} } });
  // Noon UTC on the 15th of the month 30 days ago: past, and a day every month has.
  const archivedAt = daysAgo(30);
  archivedAt.setUTCDate(15);
  archivedAt.setUTCHours(12, 0, 0, 0);
  const { id } = await fixtures.prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann!.id,
    title: "Archived exams",
    archivedAt,
  });
  await signInToFeed(page, church.members.ann!);
  await page.goto(`/prayer-requests/${id}`);
  // A year after archiving. The browser's locale picks the order of day and month.
  const day = archivedAt.getUTCDate();
  const month = archivedAt.toLocaleString("en", { month: "long", timeZone: "UTC" });
  const year = archivedAt.getUTCFullYear() + 1;
  await expect(page.getByTestId("prayer-request-deletes-on")).toHaveText(
    new RegExp(`^Will be deleted on (${day} ${month} ${year}|${month} ${day}, ${year})$`),
  );

  const bob = await otherDevice();
  await signInToFeed(bob, church.members.bob!);
  await bob.goto(`/prayer-requests/${id}`);
  await expect(bob.getByTestId("prayer-request-title")).toHaveText("Archived exams");
  await expect(bob.getByTestId("prayer-request-deletes-on")).toHaveCount(0);

  const pat = await otherDevice();
  await signInToFeed(pat, church.members.pat!);
  await pat.goto("/church-settings");
  await pat.getByTestId("retention-never").click();
  await expect(pat.getByTestId("retention-never")).toHaveAttribute("aria-checked", "true");

  await page.reload();
  await expect(page.getByTestId("prayer-request-title")).toHaveText("Archived exams");
  await expect(page.getByTestId("prayer-request-deletes-on")).toHaveCount(0);
});

test("a Member who isn't a Church Admin has no Church settings", async ({ page, fixtures }) => {
  const church = await fixtures.church({ members: { ann: {} } });
  await signInToFeed(page, church.members.ann!);
  await page.goto("/settings");
  await expect(page.getByTestId("settings-change-password")).toBeVisible();
  await expect(page.getByTestId("settings-church")).toHaveCount(0);
});
