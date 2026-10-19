import { expect, type Page, test } from "@playwright/test";

const DAY_MS = 86_400_000;

const seedPreferences = async (page: Page, lastBackupAt: number | null) => {
  await page.addInitScript((backupAt) => {
    window.localStorage.setItem(
      "zk-sats.preferences",
      JSON.stringify({ currency: "USD", lastBackupAt: backupAt }),
    );
  }, lastBackupAt);
};

test.describe("portfolio card", () => {
  test("renders the mocked portfolio and drives the range through the URL", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/");

    await expect(page.getByTestId("portfolio-value")).toHaveText("$2,340.25");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$1,720.00",
    );
    await expect(page.getByTestId("portfolio-gain")).toBeVisible();
    await expect(page.getByTestId("portfolio-change")).toBeVisible();
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(page.getByTestId("portfolio-warnings")).toBeVisible();

    await page.getByRole("button", { name: "1W" }).click();

    await expect(page).toHaveURL(/\?range=1W$/);
    await expect(page.getByRole("button", { name: "1W" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(pageErrors).toEqual([]);
  });

  test("warns when the last backup is three days old and links to settings", async ({
    page,
  }) => {
    await seedPreferences(page, Date.now() - 3 * DAY_MS);

    await page.goto("/");

    const warning = page.getByRole("link", {
      name: "Last backup was 3 days ago",
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/settings");

    await warning.click();

    await expect(page).toHaveURL(/\/settings$/);
  });

  test("names a missing backup instead of counting zero days", async ({
    page,
  }) => {
    await seedPreferences(page, null);

    await page.goto("/");

    const warning = page.getByRole("link", { name: "No backup yet" });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/settings");
    await expect(page.getByText("Last backup was 0 days ago")).toHaveCount(0);
  });

  test("renders the empty state with the add-source action", async ({
    page,
  }) => {
    await page.goto("/?empty=1");

    await expect(page.getByTestId("portfolio-empty")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add a source" }),
    ).toBeVisible();
    await expect(page.getByTestId("portfolio-card")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-breakdown")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-warnings")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toBeVisible();
  });

  test("renders the portfolio failure state", async ({ page }) => {
    await page.goto("/?portfolioError=1");

    await expect(page.getByTestId("portfolio-error")).toBeVisible();
  });
});
