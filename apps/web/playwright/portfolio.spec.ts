import { expect, type Page, test } from "@playwright/test";
import type { AcquisitionEvent } from "@zk-sats/core";

const DAY_MS = 86_400_000;
const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);

const seedPreferences = async (page: Page, lastBackupAt: number | null) => {
  await page.addInitScript((backupAt) => {
    window.localStorage.setItem(
      "zk-sats.preferences",
      JSON.stringify({ currency: "USD", lastBackupAt: backupAt }),
    );
  }, lastBackupAt);
};

const skipDemoSeed = async (page: Page) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("zk-sats.demo-seeded", "1");
  });
};

const acquisition = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

const seedLedger = async (page: Page, events: readonly AcquisitionEvent[]) => {
  await skipDemoSeed(page);
  await page.goto("/");
  await expect(page.getByTestId("portfolio-empty")).toBeVisible();

  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("zk-sats");

        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction("events", "readwrite");
          const store = transaction.objectStore("events");

          for (const row of rows) {
            store.put(row);
          }

          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
    events,
  );

  await page.reload();
};

test.describe("portfolio card", () => {
  test("renders the figures derived from the local ledger and drives the range", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const portfolioRequests: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/portfolio")) {
        portfolioRequests.push(request.url());
      }
    });

    await seedPreferences(page, null);
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
      acquisition("evt_second", FEBRUARY_20, 500_000, 15_000),
    ]);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "0.01500000 BTC",
    );
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "1,500,000 sats",
    );
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$350.00",
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$572.50");
    await expect(page.getByTestId("portfolio-change")).toBeVisible();
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(page.getByTestId("portfolio-warnings")).toBeVisible();

    await page.getByRole("button", { name: "1W" }).click();

    await expect(page).toHaveURL(/\?range=1W$/);
    await expect(page.getByRole("button", { name: "1W" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(portfolioRequests).toEqual([]);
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

  test("renders the empty state for an empty local log", async ({ page }) => {
    await skipDemoSeed(page);

    await page.goto("/");

    await expect(page.getByTestId("portfolio-empty")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add a source" }),
    ).toBeVisible();
    await expect(page.getByTestId("portfolio-card")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-breakdown")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-warnings")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toBeVisible();
  });

  test("renders the portfolio failure state when the price request fails", async ({
    page,
  }) => {
    await page.goto("/?priceError=1");

    await expect(page.getByTestId("portfolio-error")).toBeVisible();
  });
});
