// Signing in and out on the web, against the real API and Postgres (#32).
import { expect, signIn, test } from "./support/fixtures.ts";

test("signing in shows the signed-in Account's name from /api/me, and a reload keeps the session", async ({
  page,
  account,
}) => {
  await signIn(page, account.email, account.password);
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);
  await expect(page).toHaveURL("/");

  await page.reload();
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);
});

test("the email matches whatever its case and surrounding spaces", async ({ page, account }) => {
  await signIn(page, `  ${account.email.toUpperCase()} `, account.password);
  await expect(page.getByTestId("no-church-display-name")).toContainText(account.displayName);
});

test("a wrong password and an unknown email show the same generic error", async ({ page, account }) => {
  await signIn(page, account.email, "not the password");
  await expect(page.getByTestId("sign-in-error")).toHaveText("The email or password is incorrect.");

  await signIn(page, "nobody@example.org", account.password);
  await expect(page.getByTestId("sign-in-error")).toHaveText("The email or password is incorrect.");
  await expect(page.getByTestId("no-church")).toHaveCount(0);
});

test("signed out, a signed-in URL lands on sign-in", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await expect(page).toHaveURL("/sign-in");
});

test("signing out returns to sign-in with no notice, and a signed-in URL then lands on sign-in", async ({
  page,
  account,
}) => {
  await signIn(page, account.email, account.password);
  await page.getByTestId("no-church-settings").click();
  await page.getByTestId("settings-sign-out").click();
  await expect(page.getByTestId("sign-in")).toBeVisible();
  // Signing out on purpose isn't news.
  await expect(page.getByTestId("signed-out-notice")).toHaveCount(0);

  await page.goto("/settings");
  await expect(page.getByTestId("sign-in")).toBeVisible();
  await expect(page.getByTestId("settings")).toHaveCount(0);
});
