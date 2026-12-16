import { expect, type Locator, type Page } from "@playwright/test";
import type {
  AcquisitionEvent,
  Address,
  ChainStateUtxo,
  LedgerEvent,
  ReconciliationRecord,
  Source,
  StatementRecord,
} from "@zk-sats/core";
import { DEMO_WALLET_DESCRIPTOR } from "@zk-sats/core/fixtures";
import {
  DEMO_DATABASE_NAME,
  DEMO_SEEDED_KEY,
} from "../src/lib/db/database-names";
import { gotoSettled } from "./settle";

export const tableContainer = (page: Page) =>
  page.locator("[data-slot='table-container']").first();

export const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();

  if (box === null) {
    throw new Error("expected an element with a bounding box");
  }

  return box;
};

export const scrollTable = async (page: Page, left: number) =>
  tableContainer(page).evaluate((container, value) => {
    container.scrollLeft = value;

    return container.scrollLeft;
  }, left);

export const gotoAt = async (
  page: Page,
  width: number,
  height: number,
  path: string,
) => {
  await page.setViewportSize({ width, height });
  await gotoSettled(page, path);
};

export const skipDemoSeed = async (page: Page): Promise<void> => {
  await page.addInitScript((key: string) => {
    window.localStorage.setItem(key, "1");
  }, DEMO_SEEDED_KEY);
};

export const seedPreferences = async (
  page: Page,
  {
    currency = "EUR",
    lastBackupAt = null,
  }: {
    currency?: string;
    lastBackupAt?: number | null;
  } = {},
): Promise<void> => {
  await page.addInitScript(
    (preferences) => {
      window.localStorage.setItem(
        "zk-sats.preferences",
        JSON.stringify(preferences),
      );
    },
    { currency, lastBackupAt },
  );
};

export type StoredPriceRow = {
  currency: string;
  points: readonly { timestamp: number; price: number }[];
  fetchedAt: number;
  spotTimestamp: number | null;
};

export const seedLedgerRows = async (
  page: Page,
  {
    sources = [],
    events = [],
    prices = [],
    addresses = [],
    utxos = [],
    deletedEvents = [],
    statements = [],
    reconciliations = [],
    reloadPath = "/",
  }: {
    sources?: readonly Source[];
    events?: readonly LedgerEvent[];
    prices?: readonly StoredPriceRow[];
    addresses?: readonly Address[];
    utxos?: readonly ChainStateUtxo[];
    deletedEvents?: readonly { id: string; deletedAt: number }[];
    statements?: readonly StatementRecord[];
    reconciliations?: readonly ReconciliationRecord[];
    reloadPath?: string;
  } = {},
): Promise<void> => {
  await skipDemoSeed(page);
  await gotoSettled(page, "/");
  await expect(page.getByTestId("portfolio-empty")).toBeVisible();

  if (prices.length > 0) {
    // The card publishes its spot only once the document has read the series,
    // and that read saves what it fetched before it resolves: a seeded row
    // written under it is the row it overwrites.
    await expect(page.getByTestId("price-spot")).toBeVisible();
  }

  await page.evaluate(
    ({
      sourceRows,
      eventRows,
      priceRows,
      addressRows,
      utxoRows,
      deletedRows,
      statementRows,
      reconciliationRows,
      databaseName: targetDatabase,
    }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(targetDatabase);

        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction(
            [
              "sources",
              "events",
              "prices",
              "addresses",
              "utxos",
              "deleted-events",
              "statements",
              "reconciliations",
            ],
            "readwrite",
          );

          for (const row of sourceRows) {
            transaction.objectStore("sources").put(row);
          }

          for (const row of eventRows) {
            transaction.objectStore("events").put(row);
          }

          for (const row of priceRows) {
            transaction.objectStore("prices").put(row);
          }

          for (const row of addressRows) {
            transaction.objectStore("addresses").put(row);
          }

          for (const row of utxoRows) {
            transaction.objectStore("utxos").put(row);
          }

          for (const row of deletedRows) {
            transaction.objectStore("deleted-events").put(row);
          }

          for (const row of statementRows) {
            transaction.objectStore("statements").put(row);
          }

          for (const row of reconciliationRows) {
            transaction.objectStore("reconciliations").put(row);
          }

          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
    {
      sourceRows: sources,
      eventRows: events,
      priceRows: prices,
      addressRows: addresses,
      utxoRows: utxos,
      deletedRows: deletedEvents,
      statementRows: statements,
      reconciliationRows: reconciliations,
      databaseName: DEMO_DATABASE_NAME,
    },
  );

  await gotoSettled(page, reloadPath);
};

const MULTI_PAGE_START_MS = Date.UTC(2024, 7, 1);
const MULTI_PAGE_HOUR_MS = 3_600_000;

const multiPageActivityEvents = (count: number): AcquisitionEvent[] =>
  Array.from({ length: count }, (_, index): AcquisitionEvent => {
    const occurredAt = MULTI_PAGE_START_MS + index * MULTI_PAGE_HOUR_MS;

    return {
      settlementCurrency: "EUR",
      feeSats: null,
      note: null,
      counterparty: null,
      externalId: null,
      txid: null,
      basisProvenance: "recorded",
      classification: null,
      id: `evt_many_${index}`,
      type: "acquisition",
      occurredAt,
      updatedAt: occurredAt,
      sats: 10_000 + index,
      amountMinor: 1_000 + index,
      description: `Row ${index}`,
      sourceId: "src_live",
      sourceLabel: "Strike",
    };
  });

export const seedMultiPageActivity = async (
  page: Page,
  eventCount = 141,
): Promise<void> => {
  await seedLedgerRows(page, {
    sources: [
      {
        id: "src_live",
        createdAt: MULTI_PAGE_START_MS,
        updatedAt: MULTI_PAGE_START_MS,
        kind: "strike",
        label: "Strike",
        status: "active",
        lastSyncedAt: null,
        lastError: null,
      },
    ],
    events: multiPageActivityEvents(eventCount),
  });
};

type StoredEventText = { note: string | null; counterparty: string | null };

export const waitForStoredEventText = async (
  page: Page,
  id: string,
  text: StoredEventText,
): Promise<void> => {
  await expect
    .poll(
      () =>
        page.evaluate(
          ({ eventId, databaseName: targetDatabase }) =>
            new Promise<StoredEventText | null>((resolve, reject) => {
              const open = indexedDB.open(targetDatabase);

              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result;
                const request = db
                  .transaction("events", "readonly")
                  .objectStore("events")
                  .get(eventId);

                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const row = request.result as
                    | { note?: string | null; counterparty?: string | null }
                    | undefined;

                  db.close();
                  resolve(
                    row === undefined
                      ? null
                      : {
                          note: row.note ?? null,
                          counterparty: row.counterparty ?? null,
                        },
                  );
                };
              };
            }),
          { eventId: id, databaseName: DEMO_DATABASE_NAME },
        ),
      { message: `the stored event ${id} carries the text the case wrote` },
    )
    .toEqual(text);
};

type StoredRowWait = {
  store: "statements" | "sources";
  fileName?: string;
  label?: string;
  count?: number;
};

export const waitForStoredRows = async (
  page: Page,
  { store, fileName, label, count }: StoredRowWait,
): Promise<void> => {
  await page.waitForFunction(
    async ({
      store: storeName,
      fileName: waitedFile,
      label: waitedLabel,
      count: waitedCount,
      databaseName: targetDatabase,
    }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(targetDatabase);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });

      try {
        const rows = await new Promise<Record<string, unknown>[]>(
          (resolve, reject) => {
            const request = database
              .transaction(storeName, "readonly")
              .objectStore(storeName)
              .getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          },
        );

        if (waitedFile !== undefined) {
          return rows.some((row) => row.fileName === waitedFile);
        }

        if (waitedLabel !== undefined) {
          return rows.some((row) => row.label === waitedLabel);
        }

        return rows.length >= (waitedCount ?? 0);
      } finally {
        database.close();
      }
    },
    { store, fileName, label, count, databaseName: DEMO_DATABASE_NAME },
  );
};

export const expandImportReports = async (page: Page): Promise<void> => {
  const toggles = page.getByTestId("report-file-toggle");

  for (let index = 0; index < (await toggles.count()); index += 1) {
    const toggle = toggles.nth(index);

    if ((await toggle.getAttribute("aria-expanded")) === "false") {
      await toggle.click();
    }
  }
};

export const expandUnrecognisedSummary = async (
  page: Page,
  testId: string,
): Promise<void> => {
  const summary = page.getByTestId(testId).first();

  await expect(summary).toBeVisible();
  if ((await summary.getAttribute("aria-expanded")) === "false") {
    await summary.click();
  }
};

export const importStatement = async (
  page: Page,
  fileName: string,
  csv: string,
  label: string,
  imported: number,
  {
    asNewAccount = false,
    timeout = 30_000,
  }: { asNewAccount?: boolean; timeout?: number } = {},
): Promise<void> => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();

  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Strike statements" }).click();

  if (asNewAccount) {
    await page.getByLabel("Account").click();
    await page.getByRole("option", { name: "New account" }).click();
  }

  const labelInput = page.getByTestId("source-label-input");

  if (await labelInput.isVisible()) {
    await labelInput.fill(label);
  }

  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name: fileName,
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    },
  ]);
  await page.getByTestId("strike-csv-submit").click();

  await expect(page.getByTestId("sources-import-report")).toBeVisible({
    timeout,
  });
  await expandImportReports(page);

  await expect(page.getByTestId("report-counts")).toContainText(
    `${imported} imported`,
    { timeout },
  );
  await expect(page.getByTestId("report-unrecognised")).toHaveCount(0);

  await page.getByTestId("strike-csv-done").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

export const addWallet = async (
  page: Page,
  {
    label = "Ledger",
    descriptor = DEMO_WALLET_DESCRIPTOR,
    timeout = 30_000,
  }: { label?: string; descriptor?: string; timeout?: number } = {},
): Promise<void> => {
  await page.getByTestId("sources-add").click();
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Wallet descriptor" }).click();
  await page.getByTestId("source-label-input").fill(label);
  await page.getByTestId("wallet-descriptor-input").fill(descriptor);
  await page.getByTestId("wallet-descriptor-submit").click();
  await expect(page.getByTestId("wallet-scan-done")).toBeVisible({ timeout });
  await page.getByTestId("wallet-scan-done-button").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};
