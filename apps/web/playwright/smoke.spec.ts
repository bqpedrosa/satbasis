import { expect, test } from "@playwright/test";
import { gotoSettled } from "./settle";

test("home page loads successfully", async ({ page }) => {
  const response = await gotoSettled(page, "/");

  expect(response?.ok()).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Home", level: 1 }),
  ).toBeVisible();
});
