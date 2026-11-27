import { expect, test } from "@playwright/test";
import { gotoSettled } from "./settle";

test.describe("price card", () => {
  test("renders the mocked price and drives the range through the URL", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await gotoSettled(page, "/");

    await expect(page.getByTestId("price-spot")).toHaveText("$61,500.00");
    await expect(page.getByTestId("price-change")).toHaveText(/×$/);

    await page.getByRole("button", { name: "1W" }).click();

    await expect(page).toHaveURL(/\?range=1W$/);
    await expect(page.getByRole("button", { name: "1W" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("price-change")).toHaveText(/%$/);
    await expect(page.getByTestId("price-change-empty")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toHaveText("$61,500.00");

    const chart = page.getByLabel("Bitcoin price over the selected range");
    await chart.hover();

    await expect(chart.locator(".recharts-tooltip-wrapper")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("renders the provider failure state", async ({ page }) => {
    await gotoSettled(page, "/?priceError=1");

    await expect(page.getByTestId("price-error")).toBeVisible();
  });
});
