import { expect, test } from "@playwright/test";
import { skipDemoSeed } from "./ledger-helpers";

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

test.describe("when the browser refuses the mock worker", () => {
  test.use({ serviceWorkers: "block" });

  test("names the worker instead of rendering nothing", async ({ page }) => {
    await skipDemoSeed(page);

    await page.goto("/");

    const alert = page.getByTestId("mock-start-error");

    await expect(alert).toBeVisible();
    await expect(alert).toContainText("mock service worker did not start");
  });
});
