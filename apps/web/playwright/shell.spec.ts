import { expect, test } from "@playwright/test";
import { gotoSettled } from "./settle";

const ROUTES = [
  { path: "/", heading: "Home" },
  { path: "/activity", heading: "Activity" },
  { path: "/sources", heading: "Sources" },
  { path: "/settings", heading: "Settings" },
];

test.describe("app shell", () => {
  for (const { path, heading } of ROUTES) {
    test(`renders the sidebar and heading on ${path}`, async ({ page }) => {
      await gotoSettled(page, path);

      await expect(
        page.getByRole("heading", { name: heading, level: 1 }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: heading })).toBeVisible();
    });
  }

  test("navigates between screens from the sidebar", async ({ page }) => {
    await gotoSettled(page, "/");
    await page.getByRole("link", { name: "Activity" }).click();

    await expect(page).toHaveURL(/\/activity$/);
    await expect(
      page.getByRole("heading", { name: "Activity", level: 1 }),
    ).toBeVisible();
  });

  test("keeps the sidebar expanded on desktop with no toggle", async ({
    page,
  }) => {
    await gotoSettled(page, "/");

    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await expect(
      page.getByRole("button", { name: "Toggle sidebar" }),
    ).toBeHidden();

    await page.keyboard.press("Control+B");

    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await expect(
      page.locator('[data-sidebar="menu-button"] span', {
        hasText: "Activity",
      }),
    ).toBeVisible();
  });
});
