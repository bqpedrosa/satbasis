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

  test("navigation sidebar spans the full viewport width on mobile", async ({
    page,
  }) => {
    const sheet = page.locator('[data-mobile="true"]');
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");
    await trigger.click();

    await expect.poll(async () => (await sheet.boundingBox())?.width).toBe(375);
    await expect.poll(async () => (await sheet.boundingBox())?.x).toBe(0);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await page.setViewportSize({ width: 700, height: 800 });
    await trigger.click();

    await expect.poll(async () => (await sheet.boundingBox())?.width).toBe(700);
    await expect.poll(async () => (await sheet.boundingBox())?.x).toBe(0);
  });

  test("closes the mobile sidebar on navigation and with the close button", async ({
    page,
  }) => {
    const sheet = page.locator('[data-mobile="true"]');
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });
    const closeButton = page.getByRole("button", {
      name: "Close sidebar",
    });

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");
    await trigger.click();
    await expect(sheet).toBeVisible();

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page).toHaveURL(/\/activity$/);
    await expect(
      page.getByRole("heading", { name: "Activity", level: 1 }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();

    await trigger.click();
    await expect(closeButton).toBeVisible();
    await expect
      .poll(async () => {
        const sheetBox = await sheet.boundingBox();
        const buttonBox = await closeButton.boundingBox();
        if (!sheetBox || !buttonBox) {
          return false;
        }
        return (
          buttonBox.x + buttonBox.width >= sheetBox.x + sheetBox.width - 16 &&
          buttonBox.x + buttonBox.width <= sheetBox.x + sheetBox.width &&
          buttonBox.y >= sheetBox.y &&
          buttonBox.y - sheetBox.y <= 16
        );
      })
      .toBe(true);

    const url = page.url();
    await closeButton.click();
    await expect(sheet).toBeHidden();
    expect(page.url()).toBe(url);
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
