import { expect, type Page, test } from "@playwright/test";
import { addStrikeKey, readStoredKey } from "./strike-key-helpers";

const chooseCurrency = async (page: Page, name: string) => {
  await page.getByTestId("settings-currency").click();
  await page.getByRole("option", { name }).click();
};

test.describe("settings screen", () => {
  test("persists the display currency across a reload", async ({ page }) => {
    await page.goto("/settings");

    await chooseCurrency(page, "Euro (EUR)");
    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );

    await page.reload();

    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );
  });

  test("applies the display currency to the home screen", async ({ page }) => {
    await page.goto("/settings");
    await chooseCurrency(page, "Euro (EUR)");

    await page.goto("/");

    await expect(page.getByTestId("price-spot")).toContainText("€");
  });

  test("states what each deployment mode can see", async ({ page }) => {
    await page.goto("/settings");

    await expect(page.getByTestId("settings-trust-self-hosted")).toContainText(
      "your queries never reach us",
    );
    await expect(page.getByTestId("settings-trust-hosted")).toContainText(
      "It can see which addresses you query — and nothing else.",
    );
  });

  test("exports an encrypted backup file", async ({ page }) => {
    await page.goto("/settings");

    await expect(page.getByTestId("backup-last")).toHaveText("Never");

    await page.getByTestId("backup-export").click();
    await expect(page.getByTestId("backup-export-dialog")).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(2);

    await page
      .getByTestId("backup-passphrase")
      .fill("correct horse battery staple");
    await page
      .getByTestId("backup-passphrase-confirm")
      .fill("a different passphrase");
    await expect(page.getByTestId("backup-mismatch")).toBeVisible();

    await page
      .getByTestId("backup-passphrase-confirm")
      .fill("correct horse battery staple");
    await expect(page.getByTestId("backup-mismatch")).toHaveCount(0);

    const downloadPromise = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/\.zksats$/);
    await expect(page.getByTestId("backup-export-dialog")).toHaveCount(0);
    await expect(page.getByTestId("backup-last")).toHaveText("Today");
  });

  test("keeps restore as not wired", async ({ page }) => {
    await page.goto("/settings");

    await page.getByTestId("backup-restore").click();
    await expect(page.getByTestId("backup-not-wired")).toContainText(
      "Restore from backup",
    );
  });

  test("deletes all local data only after confirmation", async ({ page }) => {
    await page.goto("/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    await page.goto("/settings");
    await page.getByTestId("settings-theme").click();
    await page.getByRole("option", { name: "Dark" }).click();
    await expect(page.getByTestId("settings-theme")).toContainText("Dark");

    await page.getByTestId("settings-delete-open").click();

    await expect(page.getByTestId("settings-delete-dialog")).toBeVisible();
    await page.getByTestId("settings-delete-confirm").click();

    await expect(page.getByTestId("settings-delete-dialog")).toHaveCount(0);
    await expect(page.getByTestId("settings-theme")).toContainText("System");

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-empty")).toBeVisible();

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("sources-empty")).toBeVisible();
  });

  test("forgets the stored strike key without removing the source", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await page.goto("/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Strike stored",
      apiKey,
      optIn: true,
    });
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await page.reload();
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await page.goto("/settings");
    await page.getByTestId("settings-strike-key-forget").click();
    await page.getByTestId("settings-strike-key-confirm").click();

    await expect.poll(() => readStoredKey(page, sourceId)).toBeNull();

    await page.reload();
    expect(await readStoredKey(page, sourceId)).toBeNull();

    await page.goto("/sources");
    await expect(page.getByText("Strike stored")).toBeVisible();
  });

  test("does not scroll the page sideways", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/settings");

    await expect(page.getByTestId("settings-preferences")).toBeVisible();

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow).toBeLessThanOrEqual(0);
  });
});
