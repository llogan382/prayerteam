// Email Invites on the web, against the real API, its job runner, Postgres
// and Mailpit (#43).
import type { Page } from "@playwright/test";
import { expect, signInToFeed, test } from "./support/fixtures.ts";
import { inviteLinksSentTo } from "./support/mailpit.ts";

const unique = () => crypto.randomUUID().slice(0, 8);

async function sendFromInvitesScreen(page: Page, email: string) {
  await page.goto("/settings");
  await page.getByTestId("settings-invites").click();
  await page.getByTestId("invites-email").fill(email);
  await page.getByTestId("invites-send").click();
  await expect(page.getByTestId("invites-send-success")).toBeVisible();
}

test("a Church Admin's invite reaches Mailpit, and a new person joins the default Team from its link", async ({
  page,
  browser,
  baseURL,
  fixtures,
}) => {
  const church = await fixtures.church({ name: `Grace ${unique()}`, members: { pat: { churchAdmin: true } } });
  const email = `nia-${unique()}@example.org`;
  await signInToFeed(page, church.members.pat!);
  await sendFromInvitesScreen(page, email);
  await expect(page.getByTestId(`invite-row-${email}`)).toBeVisible();

  const [link] = await inviteLinksSentTo(email);
  const invited = await (await browser.newContext({ baseURL })).newPage();
  await invited.goto(link!);
  await expect(invited.getByTestId("invite-church")).toHaveText(`Join ${church.name}`);
  await expect(invited.getByTestId("invite-email")).toContainText(email);
  await invited.getByTestId("invite-display-name").fill("Nia New");
  await invited.getByTestId("invite-password").fill("correct horse battery");
  await invited.getByTestId("invite-terms").click();
  await invited.getByTestId("invite-join").click();

  await expect(invited.getByTestId("feed")).toBeVisible();
  await expect(invited.getByTestId("joined-note")).toBeVisible();
  await invited.reload();
  await expect(invited.getByTestId("feed")).toBeVisible();
});

test("an existing Account, signed out, signs in on the invite page and joins", async ({ page, fixtures }) => {
  const church = await fixtures.church({ name: `Grace ${unique()}`, members: { pat: { churchAdmin: true } } });
  const account = await fixtures.account();
  const token = await fixtures.emailInvite(church, { email: account.email, senderMemberId: church.members.pat!.id });

  await page.goto(`/invite/${token}`);
  await expect(page.getByTestId("invite-sign-in-prompt")).toBeVisible();
  await page.getByTestId("invite-sign-in-password").fill(account.password);
  await page.getByTestId("invite-sign-in").click();
  await page.getByTestId("invite-accept").click();

  await expect(page.getByTestId("feed")).toBeVisible();
});

test("after a resend the first link says a newer invite was sent, and after cancelling the link says so", async ({
  page,
  browser,
  baseURL,
  fixtures,
}) => {
  const church = await fixtures.church({ name: `Grace ${unique()}`, members: { pat: { churchAdmin: true } } });
  const email = `nia-${unique()}@example.org`;
  await signInToFeed(page, church.members.pat!);
  await sendFromInvitesScreen(page, email);
  const [first] = await inviteLinksSentTo(email);
  await page.getByTestId(`invite-resend-${email}`).click();
  const [, second] = await inviteLinksSentTo(email, 2);
  const invited = await (await browser.newContext({ baseURL })).newPage();
  await invited.goto(first!);
  await expect(invited.getByTestId("invite-refused-invite_superseded")).toBeVisible();

  await page.getByTestId(`invite-cancel-${email}`).click();
  await expect(page.getByTestId("invites-none")).toBeVisible();
  await invited.goto(second!);
  await expect(invited.getByTestId("invite-refused-invite_cancelled")).toBeVisible();
});
