import { expect, test } from "@playwright/test";

test.describe("mock page", () => {
  test("renders the translated heading", async ({ page }) => {
    await page.goto("/mock");

    await expect(page.getByTestId("mock-title")).toHaveText(
      "API Mock Playground",
    );
  });

  test("renders health data served by the MSW handler", async ({ page }) => {
    await page.goto("/mock");

    await expect(page.getByTestId("health-status")).toHaveText("ok");
  });
});
