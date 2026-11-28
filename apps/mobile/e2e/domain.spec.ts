import { expect, test } from "@playwright/test";

test("the sign-in screen shows the tagline from the shared domain package", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("sign-in-tagline")).toHaveText("Pray for one another");
});
