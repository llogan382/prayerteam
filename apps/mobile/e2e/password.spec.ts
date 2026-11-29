// Forgotten and changed passwords on the web, against the real API,
// Postgres and Mailpit (#32).
import { expect, otherDevice, signIn, test } from "./support/fixtures.ts";
import { resetLinkSentTo } from "./support/mailpit.ts";

const newPassword = "a brand new passphrase";

test("forgot password: the emailed link sets a new password once, and every device is signed out", async ({
  page,
  browser,
  baseURL,
  account,
}) => {
  // Already signed in elsewhere, as whoever knew the old password might be.
  const elsewhere = await otherDevice(browser, baseURL);
  await signIn(elsewhere, account.email, account.password);
  await expect(elsewhere.getByTestId("no-church")).toBeVisible();

  await page.goto("/sign-in");
  await page.getByTestId("sign-in-forgot-password").click();
  await page.getByTestId("forgot-password-email").fill(account.email);
  await page.getByTestId("forgot-password-submit").click();
  await expect(page.getByTestId("forgot-password-sent")).toBeVisible();

  const link = await resetLinkSentTo(account.email);
  await page.goto(link);
  // The same rule as everywhere else: at least 8 characters.
  await page.getByTestId("reset-password-new").fill("short");
  await page.getByTestId("reset-password-submit").click();
  await expect(page.getByTestId("reset-password-error")).toBeVisible();
  await page.getByTestId("reset-password-new").fill(newPassword);
  await page.getByTestId("reset-password-submit").click();
  await expect(page.getByTestId("reset-password-done")).toBeVisible();

  // The link works once.
  await page.goto(link);
  await page.getByTestId("reset-password-new").fill("yet another passphrase");
  await page.getByTestId("reset-password-submit").click();
  await expect(page.getByTestId("reset-password-expired")).toBeVisible();

  // The other device's next request finds its session revoked.
  await elsewhere.reload();
  await expect(elsewhere.getByTestId("sign-in")).toBeVisible();

  await signIn(page, account.email, account.password);
  await expect(page.getByTestId("sign-in-error")).toHaveText("The email or password is incorrect.");
  await signIn(page, account.email, newPassword);
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);
});

test("change password: this device stays signed in, the other is told it was signed out, and only the new password works", async ({
  page,
  browser,
  baseURL,
  account,
}) => {
  const elsewhere = await otherDevice(browser, baseURL);
  await signIn(elsewhere, account.email, account.password);
  await expect(elsewhere.getByTestId("no-church")).toBeVisible();

  await signIn(page, account.email, account.password);
  await page.getByTestId("no-church-settings").click();
  await page.getByTestId("settings-change-password").click();

  await page.getByTestId("change-password-current").fill("not the password");
  await page.getByTestId("change-password-new").fill(newPassword);
  await page.getByTestId("change-password-submit").click();
  await expect(page.getByTestId("change-password-error")).toHaveText("Your current password is incorrect.");

  await page.getByTestId("change-password-current").fill(account.password);
  await page.getByTestId("change-password-new").fill(newPassword);
  await page.getByTestId("change-password-submit").click();
  await expect(page.getByTestId("change-password-done")).toBeVisible();

  // Still signed in here, even after a reload.
  await page.goto("/");
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);

  // The other device, still showing Home, learns on its next API request:
  // coming back to the tab refetches GET /api/me, which gets 401.
  await elsewhere.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(elsewhere.getByTestId("signed-out-notice")).toBeVisible();

  await page.goto("/settings");
  await page.getByTestId("settings-sign-out").click();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await signIn(page, account.email, account.password);
  await expect(page.getByTestId("sign-in-error")).toHaveText("The email or password is incorrect.");
  await signIn(page, account.email, newPassword);
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);
});
