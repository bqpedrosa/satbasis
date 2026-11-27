import { expect, type Page, test } from "@playwright/test";
import { gotoSettled } from "./settle";

const readCursor = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .evaluate((element) => getComputedStyle(element).cursor);

test.describe("cursor affordances", () => {
  test("shows a pointer over a Button", async ({ page }) => {
    await gotoSettled(page, "/settings");

    await expect(page.getByTestId("settings-delete-open")).toBeVisible();

    expect(await readCursor(page, "settings-delete-open")).toBe("pointer");
  });

  test("shows a pointer over the activity sort toggle", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-table")).toBeVisible();

    expect(await readCursor(page, "activity-sort-date")).toBe("pointer");
  });

  test("shows a pointer over the select trigger", async ({ page }) => {
    await gotoSettled(page, "/settings");

    await expect(page.getByTestId("settings-currency")).toBeVisible();

    expect(await readCursor(page, "settings-currency")).toBe("pointer");

    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-type-filter")).toBeVisible();

    expect(await readCursor(page, "activity-type-filter")).toBe("pointer");
  });
});
