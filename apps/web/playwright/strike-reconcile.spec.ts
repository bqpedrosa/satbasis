import { expect, type Page, test } from "@playwright/test";
import type { ReconciliationRecord } from "@satbasis/core";
import { STRIKE_CSV_STATEMENT } from "@satbasis/core/fixtures";
import { DEMO_DATABASE_NAME } from "../src/lib/db/database-names";
import { readStoreRow } from "./indexed-db";
import { gotoSettled, reloadSettled } from "./settle";
import { addStrikeKey } from "./strike-key-helpers";

const API_KEY = "fake-strike-key-for-tests";
const SEEDED_CHECKED_AT = Date.UTC(2024, 0, 15, 12, 0);
const SEEDED_LEDGER_SATS = 999_999;
const STALE_WARNING = /no longer matches the ledger/;

const openReconcile = async (page: Page, label: string): Promise<void> => {
  await page
    .getByRole("button", { name: `Reconcile ${label} against Strike` })
    .click();
  await expect(page.getByTestId("source-reconciliation-dialog")).toBeVisible();
};

const seedOpenEvent = async (page: Page, sourceId: string): Promise<void> => {
  await page.evaluate(
    async ({ accountSourceId, databaseName }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(databaseName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });

      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction("events", "readwrite");
          transaction.objectStore("events").put({
            id: "evt_home_open",
            type: "acquisition",
            occurredAt: Date.UTC(2024, 0, 10),
            updatedAt: Date.UTC(2024, 0, 10),
            settlementCurrency: "USD",
            sats: 50_000,
            feeSats: null,
            description: null,
            note: null,
            sourceId: accountSourceId,
            sourceLabel: "Strike live",
            counterparty: null,
            externalId: null,
            txid: null,
            amountMinor: 5_000_000,
            basisProvenance: "recorded",
            classification: null,
          });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        database.close();
      }
    },
    { accountSourceId: sourceId, databaseName: DEMO_DATABASE_NAME },
  );
};

const trackStrikeBalanceRequests = (page: Page): string[] => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("api.strike.me/v1/balances")) {
      requests.push(request.url());
    }
  });

  return requests;
};

const ageReconciliationRecord = async (
  page: Page,
  sourceId: string,
  checkedAt: number,
): Promise<void> => {
  await page.evaluate(
    async ({
      accountSourceId,
      agedCheckedAt,
      databaseName,
    }: {
      accountSourceId: string;
      agedCheckedAt: number;
      databaseName: string;
    }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(databaseName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });

      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction(
            "reconciliations",
            "readwrite",
          );
          const store = transaction.objectStore("reconciliations");
          const read = store.get(accountSourceId);
          read.onsuccess = () => {
            store.put({ ...read.result, checkedAt: agedCheckedAt });
          };
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        database.close();
      }
    },
    {
      accountSourceId: sourceId,
      agedCheckedAt: checkedAt,
      databaseName: DEMO_DATABASE_NAME,
    },
  );
};

const addAccount = async (page: Page): Promise<void> => {
  await addStrikeKey(page, {
    label: "Strike live",
    apiKey: API_KEY,
    optIn: false,
    newAccount: true,
  });
};

const seedReconciliationRecord = async (
  page: Page,
  sourceId: string,
): Promise<void> => {
  await page.evaluate(
    async ({ accountSourceId, checkedAt, databaseName, ledgerSats }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(databaseName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });

      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction(
            "reconciliations",
            "readwrite",
          );
          transaction.objectStore("reconciliations").put({
            sourceId: accountSourceId,
            checkedAt,
            ledgerSats,
            currentSats: 0,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 0,
            stacks: [],
            exchangeDeposits: [],
          });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        database.close();
      }
    },
    {
      accountSourceId: sourceId,
      checkedAt: SEEDED_CHECKED_AT,
      databaseName: DEMO_DATABASE_NAME,
      ledgerSats: SEEDED_LEDGER_SATS,
    },
  );
};

const trackStrikeBalanceStatuses = (page: Page): number[] => {
  const statuses: number[] = [];
  page.on("response", (response) => {
    if (response.url().includes("api.strike.me/v1/balances")) {
      statuses.push(response.status());
    }
  });

  return statuses;
};

const openStaleHome = async (page: Page) => {
  await gotoSettled(page, "/sources");
  const sourceId = await addStrikeKey(page, {
    label: "Strike live",
    apiKey: API_KEY,
    optIn: true,
    newAccount: true,
  });
  await seedOpenEvent(page, sourceId);
  await seedReconciliationRecord(page, sourceId);
  const balanceRequests = trackStrikeBalanceRequests(page);
  const balanceStatuses = trackStrikeBalanceStatuses(page);

  await gotoSettled(page, "/?strike=refused");

  await expect.poll(() => balanceStatuses.length).toBe(1);
  expect(balanceStatuses[0]).toBe(401);
  expect(balanceRequests).toHaveLength(1);
  await expect(page.getByText(STALE_WARNING)).toBeVisible();

  return { sourceId, balanceRequests, balanceStatuses };
};

const openSourcesInDocument = async (page: Page): Promise<void> => {
  await page.getByRole("link", { name: "Sources", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/sources");
  await expect(page.getByTestId("sources-add")).toBeVisible();
};

const importStrikeStatement = async (
  page: Page,
  label: string,
): Promise<void> => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Strike statements" }).click();
  await page.getByTestId("strike-account-select").click();
  await page.getByRole("option", { name: label }).click();
  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(STRIKE_CSV_STATEMENT),
    },
  ]);
  await page.getByTestId("strike-csv-submit").click();
  await expect(page.getByTestId("sources-import-report")).toBeVisible();
  await page.getByTestId("strike-csv-done").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

test("checks an account against Strike and states the stored record on the next visit", async ({
  page,
}) => {
  await gotoSettled(page, "/sources");
  await addAccount(page);

  await openReconcile(page, "Strike live");

  await expect(page.getByTestId("reconcile-never-checked")).toBeVisible();
  expect(
    await page.getByTestId("source-reconciliation-dialog").textContent(),
  ).not.toContain(API_KEY);

  await page.getByTestId("reconcile-run").click();
  await expect(page.getByTestId("reconcile-match")).toBeVisible();

  await reloadSettled(page);
  await openReconcile(page, "Strike live");

  await expect(page.getByTestId("reconcile-checked-at")).toBeVisible();
  await expect(page.getByTestId("reconcile-match")).toBeVisible();
});

test("names the trading figure, the Stack total and the four figures beside a difference", async ({
  page,
}) => {
  await gotoSettled(page, "/sources?strike=stack");
  await addAccount(page);

  await openReconcile(page, "Strike live");
  await page.getByTestId("reconcile-run").click();

  await expect(page.getByTestId("reconcile-trading")).toContainText("0 sats");
  await expect(page.getByTestId("reconcile-stack-total")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-stack")).toContainText(
    "Vacation: 50,000 sats",
  );
  await expect(page.getByTestId("reconcile-exchange")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-difference")).toBeVisible();
  await expect(page.getByTestId("reconcile-explain-pending")).toContainText(
    "10,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-reserved")).toContainText(
    "20,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-outgoing")).toContainText(
    "30,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-available")).toContainText(
    "70,000 sats",
  );
});

test("scrolls an overflowing record until its last deposit line is inside the dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await gotoSettled(page, "/sources?strike=depositOverflow");
  await addAccount(page);

  await openReconcile(page, "Strike live");
  await page.getByTestId("reconcile-run").click();

  const deposits = page.getByTestId("reconcile-deposit-notImported");
  await expect(deposits).toHaveCount(40);
  await expect(page.getByTestId("reconcile-checked-at")).toBeVisible();
  await expect(page.getByTestId("reconcile-trading")).toContainText("0 sats");
  await expect(page.getByTestId("reconcile-stack-total")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-stack")).toContainText(
    "Vacation: 50,000 sats",
  );
  await expect(page.getByTestId("reconcile-ledger")).toBeVisible();
  await expect(page.getByTestId("reconcile-exchange")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-difference")).toBeVisible();
  await expect(page.getByTestId("reconcile-explain-pending")).toContainText(
    "10,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-reserved")).toContainText(
    "20,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-outgoing")).toContainText(
    "30,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-available")).toContainText(
    "70,000 sats",
  );
  await expect(page.locator('[data-slot="dialog-title"]')).toBeVisible();
  await expect(page.locator('[data-slot="dialog-description"]')).toBeVisible();
  await expect(page.getByTestId("reconcile-run")).toBeVisible();

  const dialogBody = page.locator('[data-slot="dialog-body"]');
  const lastDeposit = deposits.last();
  const beforeOverflow = await dialogBody.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  expect(beforeOverflow.scrollHeight).toBeGreaterThan(
    beforeOverflow.clientHeight,
  );

  const bodyBefore = await dialogBody.boundingBox();
  const lastBefore = await lastDeposit.boundingBox();
  expect(bodyBefore).not.toBeNull();
  expect(lastBefore).not.toBeNull();
  if (bodyBefore === null || lastBefore === null) {
    throw new Error("dialog body or last deposit line has no box");
  }
  expect(lastBefore.y + lastBefore.height).toBeGreaterThan(
    bodyBefore.y + bodyBefore.height,
  );

  await dialogBody.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });

  const bodyAfter = await dialogBody.boundingBox();
  const lastAfter = await lastDeposit.boundingBox();
  expect(bodyAfter).not.toBeNull();
  expect(lastAfter).not.toBeNull();
  if (bodyAfter === null || lastAfter === null) {
    throw new Error("dialog body or last deposit line has no box");
  }
  expect(lastAfter.y).toBeGreaterThanOrEqual(bodyAfter.y);
  expect(lastAfter.y + lastAfter.height).toBeLessThanOrEqual(
    bodyAfter.y + bodyAfter.height + 1,
  );

  await expect(page.locator('[data-slot="dialog-title"]')).toBeVisible();
  await expect(page.locator('[data-slot="dialog-description"]')).toBeVisible();
  await expect(page.getByTestId("reconcile-run")).toBeVisible();
  const dialog = page.getByTestId("source-reconciliation-dialog");
  const dialogBox = await dialog.boundingBox();
  const buttonBox = await page.getByTestId("reconcile-run").boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(buttonBox).not.toBeNull();
  if (dialogBox === null || buttonBox === null) {
    throw new Error("dialog or check button has no box");
  }
  expect(dialogBox.height).toBeLessThanOrEqual(568);
  expect(buttonBox.y).toBeGreaterThanOrEqual(dialogBox.y);
  expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(
    dialogBox.y + dialogBox.height,
  );
});

for (const [scenario, testId] of [
  ["refused", "reconcile-refused"],
  ["rateLimited", "reconcile-rateLimited"],
  ["unreachable", "reconcile-unreachable"],
  ["unusable", "reconcile-unusableAnswer"],
  ["unreadable", "reconcile-unusableAnswer"],
] as const) {
  test(`states ${testId} when the host answers ${scenario}`, async ({
    page,
  }) => {
    await gotoSettled(page, `/sources?strike=${scenario}`);
    await addAccount(page);

    await openReconcile(page, "Strike live");
    await page.getByTestId("reconcile-run").click();

    await expect(page.getByTestId(testId)).toBeVisible();
    await expect(page.getByTestId("reconcile-checked-at")).toHaveCount(0);
  });
}

test("states no key for an account the device holds no key for", async ({
  page,
}) => {
  await gotoSettled(page, "/sources");

  await expect(
    page.getByRole("button", { name: "Reconcile Cold storage against Strike" }),
  ).toHaveCount(0);

  await openReconcile(page, "Strike");
  await page.getByTestId("reconcile-run").click();

  await expect(page.getByTestId("reconcile-noKey")).toBeVisible();
});

test("shows the observed figure on Home open with a stored key and no dialog visit", async ({
  page,
}) => {
  await gotoSettled(page, "/sources");
  const sourceId = await addStrikeKey(page, {
    label: "Strike live",
    apiKey: API_KEY,
    optIn: true,
    newAccount: true,
  });
  await seedOpenEvent(page, sourceId);

  await gotoSettled(page, "/?strike=stack");

  await expect(page.getByTestId("portfolio-breakdown")).toContainText(
    "Observed 50,000 sats",
  );
  await expect(page.getByTestId("portfolio-breakdown")).toContainText(
    "checked",
  );
  await expect(page.getByTestId("source-reconciliation-dialog")).toHaveCount(0);
});

test("issues no Strike request when the reconciliation dialog opens", async ({
  page,
}) => {
  const balanceRequests = trackStrikeBalanceRequests(page);
  await gotoSettled(page, "/sources");
  await addAccount(page);

  await openReconcile(page, "Strike live");
  await expect(page.getByTestId("reconcile-never-checked")).toBeVisible();
  await expect(page.getByTestId("reconcile-run")).toBeVisible();
  expect(balanceRequests).toHaveLength(0);

  await page.getByTestId("reconcile-run").click();
  await expect(page.getByTestId("reconcile-match")).toBeVisible();
  expect(balanceRequests).toHaveLength(1);
});

test("keeps the last observed figure and check date on Home when the automatic refresh is refused", async ({
  page,
}) => {
  const balanceRequests = trackStrikeBalanceRequests(page);
  await gotoSettled(page, "/sources?strike=stack");
  const sourceId = await addStrikeKey(page, {
    label: "Strike live",
    apiKey: API_KEY,
    optIn: true,
    newAccount: true,
  });
  await seedOpenEvent(page, sourceId);

  await openReconcile(page, "Strike live");
  await page.getByTestId("reconcile-run").click();
  await expect(page.getByTestId("reconcile-checked-at")).toBeVisible();
  expect(balanceRequests).toHaveLength(1);

  await ageReconciliationRecord(page, sourceId, Date.UTC(2023, 0, 15, 12, 0));
  await gotoSettled(page, "/?strike=refused");
  await expect.poll(() => balanceRequests.length).toBe(2);

  await expect(page.getByTestId("portfolio-breakdown")).toContainText(
    "Observed 50,000 sats",
  );
  await expect(page.getByTestId("portfolio-breakdown")).toContainText("2023");
  await expect(page.locator("body")).not.toContainText(
    "Strike refused the key",
  );
  await expect(page.getByTestId("source-reconciliation-dialog")).toHaveCount(0);
  await expect(page.getByTestId("reconcile-refused")).toHaveCount(0);
});

test("re-runs the automatic check after a statement import and clears the stale warning", async ({
  page,
}) => {
  const { sourceId, balanceRequests, balanceStatuses } =
    await openStaleHome(page);

  await openSourcesInDocument(page);
  await importStrikeStatement(page, "Strike live");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");

  await expect.poll(() => balanceStatuses.length).toBe(2);
  expect(balanceRequests).toHaveLength(2);
  expect(balanceStatuses[1]).toBe(200);
  await expect
    .poll(async () => {
      const record = await readStoreRow<ReconciliationRecord>(
        page,
        "reconciliations",
        sourceId,
      );

      return record?.checkedAt ?? 0;
    })
    .toBeGreaterThan(SEEDED_CHECKED_AT);
  const replaced = await readStoreRow<ReconciliationRecord>(
    page,
    "reconciliations",
    sourceId,
  );

  expect(replaced?.ledgerSats).not.toBe(SEEDED_LEDGER_SATS);
  await expect(page.getByText(STALE_WARNING)).toHaveCount(0);
});

test("keeps the stale record and stale warning when the automatic check after a statement import is refused", async ({
  page,
}) => {
  const { sourceId, balanceRequests, balanceStatuses } =
    await openStaleHome(page);

  await openSourcesInDocument(page);
  await importStrikeStatement(page, "Strike live");
  await page.goBack();
  await expect.poll(() => new URL(page.url()).search).toBe("?strike=refused");

  await expect.poll(() => balanceStatuses.length).toBe(2);
  expect(balanceRequests).toHaveLength(2);
  expect(balanceStatuses[1]).toBe(401);
  const kept = await readStoreRow<ReconciliationRecord>(
    page,
    "reconciliations",
    sourceId,
  );

  expect(kept).toMatchObject({
    sourceId,
    checkedAt: SEEDED_CHECKED_AT,
    ledgerSats: SEEDED_LEDGER_SATS,
  });
  await expect(page.getByText(STALE_WARNING)).toBeVisible();
});
