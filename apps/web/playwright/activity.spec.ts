import { expect, type Locator, type Page, test } from "@playwright/test";
import type {
  AcquisitionEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
} from "@satbasis/core";
import {
  DEMO_WALLET_DESCRIPTOR,
  STRIKE_CSV_QUOTED_BOM_CRLF,
} from "@satbasis/core/fixtures";
import {
  boxOf,
  expandImportReports,
  gotoAt,
  importStatement,
  scrollTable,
  seedLedgerRows,
  seedMultiPageActivity,
  tableContainer,
  waitForStoredEventText,
} from "./ledger-helpers";
import { expectPinnedSeparator } from "./pinned-separator-helpers";
import { gotoSettled, reloadSettled } from "./settle";

const SEED_AT = Date.UTC(2024, 7, 1);
const HOUR_MS = 3_600_000;

const FILTER_CONTROL_TEST_IDS = [
  "activity-type-filter",
  "activity-source-filter",
  "activity-from-filter",
  "activity-to-filter",
  "activity-basis-filter",
] as const;

const expectFilterControlsVisible = async (page: Page) => {
  for (const testId of FILTER_CONTROL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }
};

const expectFilterControlsHidden = async (page: Page) => {
  for (const testId of FILTER_CONTROL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeHidden();
  }
};

const seededSource = (id: string, label: string): Source => ({
  id,
  createdAt: SEED_AT,
  updatedAt: SEED_AT,
  kind: "strike",
  label,
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

const eventBase = {
  settlementCurrency: "EUR",
  feeSats: null,
  note: null,
  counterparty: null,
  externalId: null,
  txid: null,
  basisProvenance: "recorded" as const,
  classification: null,
};

const PAGER_FULL_TEST_IDS = [
  "pagination-first-page",
  "pagination-previous-page",
  "pagination-page",
  "pagination-page-number-1",
  "pagination-page-number-2",
  "pagination-page-number-3",
  "pagination-page-number-4",
  "pagination-page-number-5",
  "pagination-ellipsis",
  "pagination-page-number-8",
  "pagination-next-page",
  "pagination-last-page",
] as const;

const pagerOf = (page: Page) =>
  page.getByRole("navigation", { name: "Pagination" });

const computedPagerStyle = (
  page: Page,
  property: "position" | "zIndex" | "backgroundColor",
) =>
  pagerOf(page).evaluate(
    (element, name) => getComputedStyle(element)[name],
    property,
  );

const expectSidebarExpanded = async (page: Page): Promise<void> => {
  await expect(
    page.locator('[data-slot="sidebar"][data-state]'),
  ).toHaveAttribute("data-state", "expanded");
};

const expectCompactPager = async (page: Page): Promise<void> => {
  const nav = pagerOf(page);
  await expect(nav).toHaveCount(1);
  await expect(page.getByTestId("pagination-page")).toBeVisible();
  await expect(page.getByTestId("pagination-previous-page")).toBeVisible();
  await expect(page.getByTestId("pagination-next-page")).toBeVisible();

  for (const testId of [
    "pagination-first-page",
    "pagination-last-page",
    "pagination-page-number-1",
    "pagination-page-number-2",
    "pagination-ellipsis",
  ]) {
    const hiddenControl = page.getByTestId(testId);
    await expect(hiddenControl).toHaveCount(1);
    await expect(hiddenControl).toBeAttached();
    await expect(hiddenControl).toBeHidden();
    const focused = await hiddenControl.evaluate((element) => {
      element.focus();
      return document.activeElement === element;
    });
    expect(focused).toBe(false);
  }

  await expect
    .poll(
      async () =>
        (await boxOf(page.getByTestId("pagination-previous-page"))).height,
    )
    .toBeGreaterThanOrEqual(44);
  await expect
    .poll(
      async () =>
        (await boxOf(page.getByTestId("pagination-next-page"))).height,
    )
    .toBeGreaterThanOrEqual(44);

  const cardBox = await boxOf(page.getByTestId("activity-ledger-card"));
  const navBox = await boxOf(nav);
  const previous = await boxOf(page.getByTestId("pagination-previous-page"));
  const labelLocator = page.getByTestId("pagination-page");
  const label = await boxOf(labelLocator);
  const next = await boxOf(page.getByTestId("pagination-next-page"));

  expect(navBox.x).toBeGreaterThanOrEqual(cardBox.x - 1);
  expect(navBox.x + navBox.width).toBeLessThanOrEqual(
    cardBox.x + cardBox.width + 1,
  );
  expect(previous.height).toBeGreaterThanOrEqual(44);
  expect(next.height).toBeGreaterThanOrEqual(44);
  expect(previous.x).toBeGreaterThanOrEqual(cardBox.x);
  expect(next.x + next.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
  expect(label.x).toBeGreaterThan(previous.x + previous.width);
  expect(next.x).toBeGreaterThan(label.x + label.width);
  expect(Math.abs(previous.y - next.y)).toBeLessThanOrEqual(1);
  expect(label.height).toBeLessThan(32);
  expect(label.y).toBeLessThan(previous.y + previous.height);
  expect(label.y + label.height).toBeGreaterThan(previous.y);

  const navMetrics = await nav.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(navMetrics.scrollWidth).toBeLessThanOrEqual(navMetrics.clientWidth);
  expect(
    await labelLocator.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);

  await expect.poll(() => computedPagerStyle(page, "position")).toBe("sticky");
  await expect.poll(() => computedPagerStyle(page, "zIndex")).toBe("25");
  expect(await computedPagerStyle(page, "backgroundColor")).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
};

const expectFullPager = async (page: Page): Promise<void> => {
  await expect(pagerOf(page)).toHaveCount(1);
  for (const testId of PAGER_FULL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }
  await expect.poll(() => computedPagerStyle(page, "position")).toBe("static");
  expect(await computedPagerStyle(page, "zIndex")).toBe("auto");
};

test.describe("activity screen", () => {
  test("filters the ledger by type", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-table")).toBeVisible();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await page.getByTestId("activity-type-filter").click();
    await page.getByRole("option", { name: "Disposal" }).click();

    await expect(page).toHaveURL(/\?type=disposal$/);
    await expect(page.getByTestId("activity-row")).toHaveCount(1);
  });

  test("filters by source via the URL and keeps the counterpart after a reload", async ({
    page,
  }) => {
    const outflow: SelfTransferOutEvent = {
      ...eventBase,
      id: "evt_source_out",
      type: "selfTransferOut",
      occurredAt: SEED_AT,
      updatedAt: SEED_AT,
      sats: 250_000,
      description: "Transfer row",
      sourceId: "src_origin",
      sourceLabel: "Strike",
      pairingStatus: "paired",
      pairedEventId: "evt_source_in",
    };
    const inflow: SelfTransferInEvent = {
      ...eventBase,
      id: "evt_source_in",
      type: "selfTransferIn",
      occurredAt: SEED_AT + HOUR_MS,
      updatedAt: SEED_AT + HOUR_MS,
      sats: 250_000,
      description: null,
      sourceId: "src_dest",
      sourceLabel: "Wallet",
      pairingStatus: "paired",
      pairedEventId: "evt_source_out",
    };
    const walletRow: AcquisitionEvent = {
      ...eventBase,
      id: "evt_source_wallet_row",
      type: "acquisition",
      occurredAt: SEED_AT + 2 * HOUR_MS,
      updatedAt: SEED_AT + 2 * HOUR_MS,
      sats: 50_000,
      amountMinor: 3_250,
      description: "Wallet row",
      sourceId: "src_dest",
      sourceLabel: "Wallet",
    };
    const strikeRow: AcquisitionEvent = {
      ...eventBase,
      id: "evt_source_strike_row",
      type: "acquisition",
      occurredAt: SEED_AT + 3 * HOUR_MS,
      updatedAt: SEED_AT + 3 * HOUR_MS,
      sats: 100_000,
      amountMinor: 6_500,
      description: "Strike row",
      sourceId: "src_origin",
      sourceLabel: "Strike",
    };

    await seedLedgerRows(page, {
      sources: [
        seededSource("src_origin", "Strike"),
        seededSource("src_dest", "Wallet"),
      ],
      events: [outflow, inflow, walletRow, strikeRow],
    });

    await gotoSettled(page, "/activity?sourceId=src_dest");

    await expect(page.getByTestId("activity-row")).toHaveCount(2);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "Wallet row" }),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "Strike row" }),
    ).toHaveCount(0);
    await expect(sourceCellOf(page, "Transfer row")).toHaveText(
      "Strike → Wallet",
    );

    await reloadSettled(page);

    await expect(page).toHaveURL(/\?sourceId=src_dest$/);
    await expect(page.getByTestId("activity-row")).toHaveCount(2);
    await expect(sourceCellOf(page, "Transfer row")).toHaveText(
      "Strike → Wallet",
    );
  });

  test("filters by account and dates via the URL, jumps to the last page, and reloading restores the identical view", async ({
    page,
  }) => {
    const inRange = (index: number): AcquisitionEvent => {
      const occurredAt =
        new Date(2026, 2, 10, 0, 30).getTime() + index * 1_800_000;

      return {
        ...eventBase,
        id: `evt_range_${index}`,
        type: "acquisition",
        occurredAt,
        updatedAt: occurredAt,
        sats: 10_000 + index,
        amountMinor: 1_000 + index,
        description: `Range row ${index}`,
        sourceId: "src_dest",
        sourceLabel: "Wallet",
      };
    };
    const dayStart = new Date(2026, 2, 10, 12).getTime();
    const outOfRange: AcquisitionEvent[] = [
      {
        ...eventBase,
        id: "evt_range_before",
        type: "acquisition",
        occurredAt: new Date(2026, 2, 9, 12).getTime(),
        updatedAt: new Date(2026, 2, 9, 12).getTime(),
        sats: 1,
        amountMinor: 1,
        description: "Before row",
        sourceId: "src_dest",
        sourceLabel: "Wallet",
      },
      {
        ...eventBase,
        id: "evt_range_after",
        type: "acquisition",
        occurredAt: new Date(2026, 2, 11, 12).getTime(),
        updatedAt: new Date(2026, 2, 11, 12).getTime(),
        sats: 2,
        amountMinor: 2,
        description: "After row",
        sourceId: "src_dest",
        sourceLabel: "Wallet",
      },
      {
        ...eventBase,
        id: "evt_range_other_source",
        type: "acquisition",
        occurredAt: dayStart,
        updatedAt: dayStart,
        sats: 3,
        amountMinor: 3,
        description: "Other source row",
        sourceId: "src_origin",
        sourceLabel: "Strike",
      },
    ];

    await seedLedgerRows(page, {
      sources: [
        seededSource("src_origin", "Strike"),
        seededSource("src_dest", "Wallet"),
      ],
      events: [
        ...Array.from({ length: 25 }, (_, index) => inRange(index)),
        ...outOfRange,
      ],
    });

    await gotoSettled(
      page,
      "/activity?sourceId=src_dest&from=2026-03-10&to=2026-03-10",
    );

    await expect(page.getByTestId("activity-row")).toHaveCount(20);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 2");
    await expect(page.getByLabel("From date")).toHaveValue("2026-03-10");
    await expect(page.getByLabel("To date")).toHaveValue("2026-03-10");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "Before row" }),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "After row" }),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "Other source row" }),
    ).toHaveCount(0);

    await page.getByTestId("pagination-last-page").click();

    await expect(page).toHaveURL(
      /\?sourceId=src_dest&from=2026-03-10&to=2026-03-10&page=2$/,
    );
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 2");
    await expect(page.getByTestId("activity-row")).toHaveCount(5);

    const lastPage = await page.getByTestId("activity-row").allTextContents();

    await reloadSettled(page);

    await expect(page).toHaveURL(
      /\?sourceId=src_dest&from=2026-03-10&to=2026-03-10&page=2$/,
    );
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 2");
    expect(await page.getByTestId("activity-row").allTextContents()).toEqual(
      lastPage,
    );
  });

  test("jumps to the last page and reloading restores it", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 2");
    await expect(page.getByTestId("pagination-first-page")).toBeDisabled();
    await expect(page.getByTestId("pagination-previous-page")).toBeDisabled();
    await expect(page.getByTestId("pagination-next-page")).toBeEnabled();
    await expect(page.getByTestId("pagination-last-page")).toBeEnabled();
    await expect(page.getByTestId("pagination-page-number-1")).toHaveAttribute(
      "aria-current",
      "page",
    );

    const firstPage = await page.getByTestId("activity-row").allTextContents();

    await page.getByTestId("pagination-last-page").click();

    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 2");
    await expect(page.getByTestId("activity-row")).toHaveCount(10);
    await expect(page.getByTestId("pagination-next-page")).toBeDisabled();
    await expect(page.getByTestId("pagination-last-page")).toBeDisabled();
    await expect(page.getByTestId("pagination-first-page")).toBeEnabled();
    await expect(page.getByTestId("pagination-previous-page")).toBeEnabled();
    await expect(page.getByTestId("pagination-page-number-2")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-1"),
    ).not.toHaveAttribute("aria-current", "page");

    const lastPage = await page.getByTestId("activity-row").allTextContents();

    await reloadSettled(page);

    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 2");
    expect(await page.getByTestId("activity-row").allTextContents()).toEqual(
      lastPage,
    );

    await page.getByTestId("pagination-first-page").click();

    await expect(page).toHaveURL(/\/activity$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 2");
    await expect(page.getByTestId("pagination-page-number-1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-2"),
    ).not.toHaveAttribute("aria-current", "page");
    expect(await page.getByTestId("activity-row").allTextContents()).toEqual(
      firstPage,
    );

    await page.getByTestId("pagination-page-number-2").click();

    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 2");
    await expect(page.getByTestId("pagination-page-number-2")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("keeps rendering the local feed when the browser goes offline", async ({
    page,
    context,
  }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await context.setOffline(true);

    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await context.setOffline(false);
  });

  test("sorts by date ascending", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-row").first()).toContainText(
      "Feb 28",
    );

    await page.getByTestId("activity-sort-date").click();

    await expect(page).toHaveURL(/\?order=asc$/);
    await expect(page.getByTestId("activity-row").first()).toContainText(
      "Feb 5",
    );
  });

  test("opens a row in the detail drawer", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await page.getByTestId("activity-row-open").first().click();

    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText("Date & time")).toBeVisible();
    await expect(page.getByText("Not provided").first()).toBeVisible();
  });

  test("shows the signed BTC icon in the BTC column and detail sheet", async ({
    page,
  }) => {
    await gotoSettled(page, "/activity");

    const rowAmount = page
      .getByTestId("activity-row")
      .first()
      .getByTestId("signed-btc-amount");

    await expect(rowAmount).toContainText("+₿0.00116300");
    await expect(rowAmount.locator("svg")).toBeVisible();

    await page.getByTestId("activity-row-open").first().click();

    await expect(page.getByRole("dialog")).toBeVisible();

    const detailAmount = page
      .getByRole("dialog")
      .getByTestId("signed-btc-amount");

    await expect(detailAmount).toContainText("+₿0.00116300");
    await expect(detailAmount.locator("svg")).toBeVisible();
  });

  test("links an unpaired transfer and folds the pair into one movement", async ({
    page,
  }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(2);

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Unpaired" })
      .first()
      .getByTestId("activity-row-open")
      .click();

    await page.getByTestId("activity-link-candidate").click();
    await page.getByRole("option").first().click();
    await page.getByTestId("activity-link-confirm").click();

    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Paired", { exact: true })).toHaveCount(2);
    await expect(page.getByTestId("activity-row")).toHaveCount(18);

    await reloadSettled(page);

    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Paired", { exact: true })).toHaveCount(2);
    await expect(page.getByTestId("activity-row")).toHaveCount(18);
  });

  test("declares a pending outflow and reverses the claim by re-pairing", async ({
    page,
  }) => {
    const outflow: SelfTransferOutEvent = {
      ...eventBase,
      id: "evt_declare_out",
      type: "selfTransferOut",
      occurredAt: SEED_AT,
      updatedAt: SEED_AT,
      sats: 250_000,
      description: "Declared send",
      sourceId: "src_live",
      sourceLabel: "Strike",
      pairingStatus: "pending",
      pairedEventId: null,
    };
    const inflow: SelfTransferInEvent = {
      ...eventBase,
      id: "evt_declare_in",
      type: "selfTransferIn",
      occurredAt: SEED_AT + HOUR_MS,
      updatedAt: SEED_AT + HOUR_MS,
      sats: 250_000,
      description: null,
      sourceId: "src_live",
      sourceLabel: "Strike",
      pairingStatus: "unpaired",
      pairedEventId: null,
    };

    await seedLedgerRows(page, {
      sources: [seededSource("src_live", "Strike")],
      events: [outflow, inflow],
      reloadPath: "/activity",
    });

    await expect(
      page.getByText("Awaiting pairing", { exact: true }),
    ).toHaveCount(1);

    await gotoSettled(page, "/");
    await expect(page.getByTestId("portfolio-value")).toBeVisible();

    await gotoSettled(page, "/activity");
    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Awaiting pairing" })
      .getByTestId("activity-row-open")
      .click();
    await page.getByTestId("activity-declare-disposal").click();

    await expect(page.getByText("Disposed", { exact: true })).toHaveCount(1);
    await expect(
      page.getByText("Awaiting pairing", { exact: true }),
    ).toHaveCount(0);

    await gotoSettled(page, "/");
    await expect(page.getByTestId("portfolio-value")).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: "1 outgoing transfer is still counted as yours",
      }),
    ).toHaveCount(0);

    await gotoSettled(page, "/activity");
    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Disposed" })
      .getByTestId("activity-row-open")
      .click();
    await expect(page.getByTestId("activity-declare-disposal")).toHaveCount(0);
    await page.getByTestId("activity-link-candidate").click();
    await page.getByRole("option").first().click();
    await page.getByTestId("activity-link-confirm").click();

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Disposed", { exact: true })).toHaveCount(0);

    await reloadSettled(page);

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Disposed", { exact: true })).toHaveCount(0);
  });

  test("unlinks a paired transfer and the dismissed badge survives a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/activity");

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Dismissed", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(2);

    await page
      .getByTestId("activity-row")
      .filter({ has: page.getByText("Paired", { exact: true }) })
      .getByTestId("activity-row-open")
      .click();
    await page.getByTestId("activity-unlink").click();

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Dismissed", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(2);

    await reloadSettled(page);

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Dismissed", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(2);
  });

  test("shows a scanned wallet's outputs in the feed", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await page.getByTestId("sources-add").click();
    await page.getByTestId("add-source-intake").click();
    await page.getByRole("option", { name: "Wallet descriptor" }).click();
    await page.getByTestId("source-label-input").fill("Ledger");
    await page
      .getByTestId("wallet-descriptor-input")
      .fill(DEMO_WALLET_DESCRIPTOR);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-scan-done")).toBeVisible();

    await page.getByTestId("wallet-scan-done-button").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await gotoSettled(page, "/activity?order=asc");

    const rows = page.getByTestId("activity-row").filter({ hasText: "Ledger" });

    await expect(rows).toHaveCount(5);
    const receipts = rows.filter({ hasText: "Unclassified receipt" });

    await expect(receipts).toHaveCount(3);
    await expect(receipts.filter({ hasText: "Awaiting pairing" })).toHaveCount(
      0,
    );
    await expect(receipts.filter({ hasText: "Paired" })).toHaveCount(0);
    await expect(receipts.filter({ hasText: "Unpaired" })).toHaveCount(0);
    await expect(rows.filter({ hasText: "Transfer out" })).toHaveCount(2);
    await expect(rows.filter({ hasText: "+₿0.00120000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "+₿0.00100000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "+₿0.00020000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "-₿0.00100000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "-₿0.00020000" })).toHaveCount(1);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "0.00015000" }),
    ).toHaveCount(0);
  });

  test("classifies an unclassified receipt and persists it across a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/activity");

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Received on-chain" })
      .getByTestId("activity-row-open")
      .click();

    await page.getByTestId("activity-classify-reason").click();
    await page.getByRole("option", { name: "Mining reward" }).click();
    await page.getByTestId("activity-classify-basis").fill("123.45");
    await page.getByTestId("activity-classify-confirm").click();
    await expect(page.getByTestId("activity-classify-confirm")).toHaveCount(0, {
      timeout: 15_000,
    });

    await reloadSettled(page);

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Received on-chain" })
      .getByTestId("activity-row-open")
      .click();

    await expect(page.getByRole("dialog")).toContainText("Mining reward");
    await expect(page.getByRole("dialog")).toContainText("123.45");
  });
});

const seededEvents = (): LedgerEvent[] => [
  {
    ...eventBase,
    id: "evt_live",
    type: "acquisition",
    occurredAt: SEED_AT,
    updatedAt: SEED_AT,
    sats: 100_000,
    amountMinor: 6_500,
    description: "Live row",
    sourceId: "src_live",
    sourceLabel: "Strike",
  } satisfies AcquisitionEvent,
  {
    ...eventBase,
    id: "evt_gone",
    type: "acquisition",
    occurredAt: SEED_AT - HOUR_MS,
    updatedAt: SEED_AT - HOUR_MS,
    sats: 50_000,
    amountMinor: 3_250,
    description: "Vanished row",
    sourceId: "src_gone",
    sourceLabel: "Strike",
  } satisfies AcquisitionEvent,
  {
    ...eventBase,
    id: "evt_pair_out",
    type: "selfTransferOut",
    occurredAt: SEED_AT + HOUR_MS,
    updatedAt: SEED_AT + HOUR_MS,
    sats: 250_000,
    description: "Pair row",
    sourceId: "src_gone",
    sourceLabel: "Gone Wallet",
    pairingStatus: "paired",
    pairedEventId: "evt_pair_in",
  } satisfies SelfTransferOutEvent,
  {
    ...eventBase,
    id: "evt_pair_in",
    type: "selfTransferIn",
    occurredAt: SEED_AT + 2 * HOUR_MS,
    updatedAt: SEED_AT + 2 * HOUR_MS,
    sats: 250_000,
    description: null,
    sourceId: "src_live",
    sourceLabel: "Strike",
    pairingStatus: "paired",
    pairedEventId: "evt_pair_out",
  } satisfies SelfTransferInEvent,
];

const seedOneLiveAccount = async (page: Page): Promise<void> => {
  await seedLedgerRows(page, {
    sources: [seededSource("src_live", "Renamed Strike")],
    events: seededEvents(),
  });
  await gotoSettled(page, "/activity");
  await expect(page.getByTestId("activity-row")).toHaveCount(3);
};

const sourceCellOf = (page: Page, rowText: string): Locator =>
  page
    .getByTestId("activity-row")
    .filter({ hasText: rowText })
    .locator("td")
    .last();

const openRow = async (page: Page, rowText: string): Promise<void> => {
  await page
    .getByTestId("activity-row")
    .filter({ hasText: rowText })
    .getByTestId("activity-row-open")
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

const detailSourceOf = (dialog: Locator): Locator =>
  dialog.getByText("Source", { exact: true }).locator("..").locator("dd");

test.describe("activity source mark", () => {
  test("marks a row whose source is gone and leaves a live source unqualified", async ({
    page,
  }) => {
    await seedOneLiveAccount(page);

    await expect(sourceCellOf(page, "Live row")).toHaveText("Strike");
    await expect(sourceCellOf(page, "Vanished row")).toHaveText(
      "Strike (removed source)",
    );
    await expect(sourceCellOf(page, "Pair row")).toHaveText(
      "Gone Wallet (removed source) → Strike",
    );
  });

  test("marks the detail sheet's source row when the source is gone", async ({
    page,
  }) => {
    await seedOneLiveAccount(page);

    await openRow(page, "Vanished row");
    await expect(detailSourceOf(page.getByRole("dialog"))).toHaveText(
      "Strike (removed source)",
    );

    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await openRow(page, "Live row");
    await expect(detailSourceOf(page.getByRole("dialog"))).toHaveText("Strike");
    await expect(page.getByRole("dialog")).not.toContainText("removed source");
  });
});

const soleEvent = (): LedgerEvent[] => [
  {
    ...eventBase,
    id: "evt_sole",
    type: "acquisition",
    occurredAt: SEED_AT,
    updatedAt: SEED_AT,
    sats: 100_000,
    amountMinor: 6_500,
    description: "Only row",
    sourceId: "src_sole",
    sourceLabel: "Solo Strike",
  } satisfies AcquisitionEvent,
];

test.describe("activity entry deletion", () => {
  test("deletes an entry and then removes the emptied account", async ({
    page,
  }) => {
    await seedLedgerRows(page, {
      sources: [seededSource("src_sole", "Solo Strike")],
      events: soleEvent(),
    });

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row")).toHaveCount(1);

    await openRow(page, "Only row");
    await page.getByTestId("activity-delete-open").click();
    await page.getByTestId("activity-delete-confirm").click();

    await expect(page.getByTestId("activity-row")).toHaveCount(0);
    await expect(page.getByTestId("activity-empty")).toBeVisible();

    await reloadSettled(page);
    await expect(page.getByTestId("activity-row")).toHaveCount(0);

    await gotoSettled(page, "/sources");
    await page
      .getByRole("button", { name: "Remove Solo Strike", exact: true })
      .click();
    await expect(page.getByTestId("remove-source-confirm")).toBeVisible();
    await page.getByTestId("remove-source-confirm").click();

    await expect(page.getByText("Solo Strike")).toHaveCount(0);

    await reloadSettled(page);
    await expect(page.getByText("Solo Strike")).toHaveCount(0);

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-empty")).toBeVisible();
    await expect(page.getByTestId("activity-loading")).toHaveCount(0);
    await expect(page.getByTestId("activity-row")).toHaveCount(0);
  });

  test("C22 — keeps a deleted entry deleted across a re-import of the same statement", async ({
    page,
  }) => {
    const deletedRow = "Bought, via an on-chain transaction";

    await gotoSettled(page, "/sources");
    await importStatement(
      page,
      "quoted.csv",
      STRIKE_CSV_QUOTED_BOM_CRLF,
      "Quoted Strike",
      1,
    );

    await gotoSettled(page, "/activity");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: deletedRow }),
    ).toHaveCount(1);

    await openRow(page, deletedRow);
    await page.getByTestId("activity-delete-open").click();
    await page.getByTestId("activity-delete-confirm").click();

    await expect(
      page.getByTestId("activity-row").filter({ hasText: deletedRow }),
    ).toHaveCount(0);

    await gotoSettled(page, "/sources");
    await page.getByTestId("sources-add").click();
    await expect(page.getByTestId("add-source-dialog")).toBeVisible();
    await page.getByTestId("add-source-intake").click();
    await page.getByRole("option", { name: "Strike statements" }).click();
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "quoted.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_QUOTED_BOM_CRLF),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("0 imported");
    await expect(page.getByTestId("report-counts")).toContainText("1 skipped");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-table")).toBeVisible();
    await expect(page.getByTestId("activity-loading")).toHaveCount(0);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: deletedRow }),
    ).toHaveCount(0);
  });

  test("undoing a deletion brings the entry back as it was", async ({
    page,
  }) => {
    await seedLedgerRows(page, {
      sources: [seededSource("src_sole", "Solo Strike")],
      events: soleEvent(),
    });

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row")).toHaveCount(1);

    await openRow(page, "Only row");
    await page.getByTestId("activity-delete-open").click();
    await page.getByTestId("activity-delete-confirm").click();

    await expect(page.getByTestId("activity-row")).toHaveCount(0);
    await expect(page.getByTestId("activity-undo")).toBeVisible();

    await page.getByTestId("activity-undo").click();

    await expect(page.getByTestId("activity-row")).toHaveCount(1);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "Only row" }),
    ).toHaveCount(1);
    await expect(page.getByTestId("activity-undo")).toHaveCount(0);

    await reloadSettled(page);
    await expect(page.getByTestId("activity-row")).toHaveCount(1);
  });

  test("a deletion is not undoable after a reload", async ({ page }) => {
    await seedLedgerRows(page, {
      sources: [seededSource("src_sole", "Solo Strike")],
      events: soleEvent(),
    });

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row")).toHaveCount(1);

    await openRow(page, "Only row");
    await page.getByTestId("activity-delete-open").click();
    await page.getByTestId("activity-delete-confirm").click();

    await expect(page.getByTestId("activity-row")).toHaveCount(0);
    await expect(page.getByTestId("activity-undo")).toBeVisible();

    await reloadSettled(page);

    await expect(page.getByTestId("activity-undo")).toHaveCount(0);
    await expect(page.getByTestId("activity-row")).toHaveCount(0);
    await expect(page.getByTestId("activity-empty")).toBeVisible();
  });
});

const detailTextRowOf = (dialog: Locator, label: string): Locator =>
  dialog.getByText(label, { exact: true }).locator("..").locator("dd");

const reachByTab = async (page: Page, target: Locator): Promise<void> => {
  for (let press = 0; press < 8; press += 1) {
    if (
      await target.evaluate((element) => element === document.activeElement)
    ) {
      return;
    }

    await page.keyboard.press("Tab");
  }
};

const waitForFocusFrame = async (page: Page): Promise<void> => {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
};

test.describe("activity text edit", () => {
  test("writes a note and a counterparty and keeps them across a reload", async ({
    page,
  }) => {
    await seedLedgerRows(page, {
      sources: [seededSource("src_sole", "Solo Strike")],
      events: soleEvent(),
    });

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row")).toHaveCount(1);

    await openRow(page, "Only row");
    const dialog = page.getByRole("dialog");

    await expect(detailTextRowOf(dialog, "Note")).toHaveText("Not provided");

    await page.getByTestId("activity-edit-open").click();
    await waitForFocusFrame(page);
    await page.getByLabel("Note").fill("rent");
    await page.getByLabel("Counterparty").fill("Ana");
    await page.getByTestId("activity-edit-save").click();

    await expect(detailTextRowOf(dialog, "Note")).toHaveText("rent");
    await expect(detailTextRowOf(dialog, "Counterparty")).toHaveText("Ana");
    await expect(page.getByTestId("activity-edit-save")).toHaveCount(0);

    await waitForStoredEventText(page, "evt_sole", {
      note: "rent",
      counterparty: "Ana",
    });
    await reloadSettled(page);
    await openRow(page, "Only row");

    await expect(detailTextRowOf(page.getByRole("dialog"), "Note")).toHaveText(
      "rent",
    );
    await expect(
      detailTextRowOf(page.getByRole("dialog"), "Counterparty"),
    ).toHaveText("Ana");

    await page.getByTestId("activity-edit-open").click();
    await waitForFocusFrame(page);
    await expect(page.getByLabel("Note")).toHaveValue("rent");
    await page.getByLabel("Note").fill("");
    await page.getByTestId("activity-edit-save").click();

    await expect(detailTextRowOf(page.getByRole("dialog"), "Note")).toHaveText(
      "Not provided",
    );

    await waitForStoredEventText(page, "evt_sole", {
      note: null,
      counterparty: "Ana",
    });
    await reloadSettled(page);
    await openRow(page, "Only row");

    await expect(detailTextRowOf(page.getByRole("dialog"), "Note")).toHaveText(
      "Not provided",
    );
    await expect(
      detailTextRowOf(page.getByRole("dialog"), "Counterparty"),
    ).toHaveText("Ana");
  });

  test("edits both fields from the keyboard alone", async ({ page }) => {
    await seedLedgerRows(page, {
      sources: [seededSource("src_sole", "Solo Strike")],
      events: soleEvent(),
    });

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row")).toHaveCount(1);

    await openRow(page, "Only row");
    const dialog = page.getByRole("dialog");
    const note = page.getByLabel("Note");
    const counterparty = page.getByLabel("Counterparty");
    const save = page.getByTestId("activity-edit-save");

    await page.getByTestId("activity-edit-open").focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeFocused();
    await waitForFocusFrame(page);
    await expect(note).toBeVisible();

    await reachByTab(page, note);

    await expect(note).toBeFocused();
    await page.keyboard.type("rent");
    await page.keyboard.press("Tab");

    await expect(counterparty).toBeFocused();
    await page.keyboard.type("Ana");
    await page.keyboard.press("Tab");

    await expect(save).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(detailTextRowOf(dialog, "Note")).toHaveText("rent");
    await expect(detailTextRowOf(dialog, "Counterparty")).toHaveText("Ana");
  });

  test("leaves the full activity table visible without scrolling at 1280px", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("activity-row")).not.toHaveCount(0);

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(
      page.getByTestId("activity-row").first().locator("td").first(),
    );
  });

  test("collapses the filters behind the toggle at 375px and expands them full-width (C1, C2, C3)", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("activity-filter-toggle")).toBeVisible();
    await expectFilterControlsHidden(page);

    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsVisible(page);

    const boxes = [];
    for (const testId of FILTER_CONTROL_TEST_IDS) {
      boxes.push(await boxOf(page.getByTestId(testId)));
    }
    for (const [index, box] of boxes.entries()) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.width).toBeGreaterThanOrEqual(300);
      expect(box.width).toBeCloseTo(boxes[0].width, 0);
      if (index > 0) {
        expect(box.y).toBeGreaterThanOrEqual(
          boxes[index - 1].y + boxes[index - 1].height - 1,
        );
      }
    }

    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsHidden(page);
  });

  test("writes the type filter and removes page from inside the expanded panel at 375px (C4)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/activity?page=2");

    await page.getByTestId("activity-filter-toggle").click();
    await page.getByTestId("activity-type-filter").click();
    await page.getByRole("option", { name: "Disposal" }).click();

    await expect(page).toHaveURL(/\?type=disposal$/);
  });

  test("shows the filter bar with no toggle at 1280px (C5)", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("activity-filter-toggle")).toBeHidden();
    await expectFilterControlsVisible(page);
  });

  test("remembers the expanded panel across the sm crossing (C6)", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");
    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsVisible(page);

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(page.getByTestId("activity-filter-toggle")).toBeHidden();
    await expectFilterControlsVisible(page);
    const firstAtDesktop = await boxOf(
      page.getByTestId(FILTER_CONTROL_TEST_IDS[0]),
    );
    const secondAtDesktop = await boxOf(
      page.getByTestId(FILTER_CONTROL_TEST_IDS[1]),
    );
    expect(secondAtDesktop.x).toBeGreaterThan(firstAtDesktop.x);
    expect(secondAtDesktop.y).toBeLessThan(
      firstAtDesktop.y + firstAtDesktop.height - 1,
    );

    await page.setViewportSize({ width: 375, height: 667 });
    await expectFilterControlsVisible(page);
  });

  test("shows exactly Previous, the page-of label and Next on one row at 375px, with Next fully in the viewport and tappable to page 2", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);

    await page.getByTestId("pagination-next-page").click();

    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 8");
    await expect(page.getByTestId("pagination-page-number-2")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-1"),
    ).not.toHaveAttribute("aria-current", "page");
  });

  test("shows First, Previous, the page-of label, the boundary/ellipsis numbered window, Next and Last in one left-aligned cluster at 1280px", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectFullPager(page);

    const testIds = [...PAGER_FULL_TEST_IDS];
    const cluster = page.getByTestId("pagination-first-page").locator("..");
    const clusterBox = await boxOf(cluster);
    const clusterPaddingLeft = await cluster.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingLeft),
    );
    const boxes = [];
    for (const testId of testIds) {
      boxes.push(await boxOf(page.getByTestId(testId)));
    }
    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    const firstGap = boxes[1].x - (boxes[0].x + boxes[0].width);
    expect(
      Math.abs(first.x - (clusterBox.x + clusterPaddingLeft)),
    ).toBeLessThanOrEqual(1);
    expect(firstGap).toBeGreaterThanOrEqual(4);
    expect(firstGap).toBeLessThanOrEqual(16);
    for (const [index, box] of boxes.entries()) {
      if (index > 0) {
        const prior = boxes[index - 1];
        const gap = box.x - (prior.x + prior.width);
        expect(Math.abs(gap - firstGap)).toBeLessThanOrEqual(1);
        expect(gap).toBeGreaterThanOrEqual(4);
        expect(gap).toBeLessThanOrEqual(16);
        expect(box.x).toBeGreaterThan(prior.x);
        expect(box.y + box.height).toBeGreaterThan(first.y);
        expect(box.y).toBeLessThan(first.y + first.height);
      }
    }
    expect(last.x + last.width).toBeLessThan(1080);
    expect(Math.abs(boxes[1].y - boxes[0].y)).toBeLessThanOrEqual(1);

    await page.getByTestId("pagination-last-page").click();

    await expect(page).toHaveURL(/\?page=8$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 8 of 8");
    await expect(page.getByTestId("pagination-page-number-8")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-1"),
    ).not.toHaveAttribute("aria-current", "page");
  });

  test("chooses the compact pager from the ledger card's container at 822x1231 with the sidebar expanded", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 822, 1231, "/activity");
    await expectSidebarExpanded(page);

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);
  });

  test("switches the pager from full to compact on a live 1280x800 to 822x1231 resize without reloading", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 1280, 800, "/activity");
    await expectSidebarExpanded(page);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectFullPager(page);
    await page.evaluate(() => {
      (
        window as unknown as { __pagerResizeMarker?: string }
      ).__pagerResizeMarker = "kept";
    });

    await page.setViewportSize({ width: 822, height: 1231 });
    await expectSidebarExpanded(page);
    await expectCompactPager(page);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __pagerResizeMarker?: string })
            .__pagerResizeMarker,
      ),
    ).toBe("kept");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectSidebarExpanded(page);
    await expectFullPager(page);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __pagerResizeMarker?: string })
            .__pagerResizeMarker,
      ),
    ).toBe("kept");
  });

  test("keeps the compact pager sticky and tappable through the table at 375x667 and settles it below the last row", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 375, 667, "/activity");
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);

    const rows = page.getByTestId("activity-row");
    const middleRow = rows.nth(10);
    await middleRow.scrollIntoViewIfNeeded();
    const middleBox = await boxOf(middleRow);
    expect(middleBox.y).toBeLessThan(667);
    expect(middleBox.y + middleBox.height).toBeGreaterThan(0);
    const stickyNav = await boxOf(pagerOf(page));
    expect(Math.abs(stickyNav.y + stickyNav.height - 667)).toBeLessThanOrEqual(
      2,
    );

    await page.getByTestId("pagination-next-page").click();
    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 8");
    await expect(rows.first()).toContainText("Row 120");

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const lastRow = rows.last();
    await expect(lastRow).toBeVisible();
    const lastRowBox = await boxOf(lastRow);
    const cardBox = await boxOf(page.getByTestId("activity-ledger-card"));
    const settledNavBox = await boxOf(pagerOf(page));
    expect(settledNavBox.y).toBeGreaterThanOrEqual(
      lastRowBox.y + lastRowBox.height - 1,
    );
    expect(settledNavBox.y + settledNavBox.height).toBeLessThanOrEqual(668);
    expect(
      Math.abs(
        settledNavBox.y + settledNavBox.height - (cardBox.y + cardBox.height),
      ),
    ).toBeLessThanOrEqual(2);
  });
});

test.describe("activity pinned date column", () => {
  test("pins the date column and its sort button after scrolling at 375px", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("activity-row")).not.toHaveCount(0);

    const container = tableContainer(page);
    const row = page.getByTestId("activity-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;
    await expect(page.locator("th").first()).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedHeadAfter = await boxOf(page.locator("th").first());
    const pinnedCellAfter = await boxOf(row.locator("td").first());
    const sortButton = page.getByTestId("activity-sort-date");
    const sortAfter = await boxOf(sortButton);
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedCellAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(pinnedHeadAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(sortAfter.x).toBeGreaterThanOrEqual(containerAfter.x - 1);
    expect(sortAfter.x).toBeLessThan(containerAfter.x + pinnedHeadAfter.width);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(row.locator("td").first());

    await sortButton.click();

    await expect(page).toHaveURL(/\?order=asc$/);
    await expect(page.locator("th").first()).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    await row.getByTestId("activity-row-open").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("pins the date column at a non-mobile overflowing width", async ({
    page,
  }) => {
    await gotoAt(page, 768, 720, "/activity");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);

    const row = page.getByTestId("activity-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedAfter = await boxOf(row.locator("td").first());
    const sortAfter = await boxOf(page.getByTestId("activity-sort-date"));
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedAfter.x - containerAfter.x)).toBeLessThanOrEqual(2);
    expect(sortAfter.x).toBeGreaterThanOrEqual(containerAfter.x - 1);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
  });
});

test.describe("activity detail sheet geometry", () => {
  const openReceiptSheet = async (page: Page): Promise<Locator> => {
    const row = page
      .getByTestId("activity-row")
      .filter({ hasText: "Unclassified receipt" })
      .first();
    await row.scrollIntoViewIfNeeded();
    expect(await scrollTable(page, 150)).toBeGreaterThan(0);
    await row.getByTestId("activity-row-open").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await waitForFocusFrame(page);
    return dialog;
  };

  const expectTopAnchoredFullWidthSheet = async (
    page: Page,
    width: number,
    height: number,
  ): Promise<void> => {
    await gotoAt(page, width, height, "/activity");
    const dialog = await openReceiptSheet(page);
    const title = dialog.locator('[data-slot="sheet-title"]');
    const amount = dialog.getByTestId("activity-detail-amount");

    await expect(title).toHaveText("Unclassified receipt");
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(amount).toBeInViewport({ ratio: 1 });

    const dialogBox = await boxOf(dialog);
    expect(Math.abs(dialogBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.width - width)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.height - height)).toBeLessThanOrEqual(1);

    const scrollPort = await dialog.evaluate((element) => ({
      scrollTop: element.scrollTop,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    }));
    expect(scrollPort.overflowY).toBe("auto");
    expect(scrollPort.scrollTop).toBe(0);
    expect(scrollPort.scrollHeight).toBeGreaterThan(scrollPort.clientHeight);

    const focusAnchor = await dialog.evaluate((element) => ({
      onPopup: document.activeElement === element,
      activeSlot:
        document.activeElement instanceof Element
          ? document.activeElement.getAttribute("data-slot")
          : null,
    }));
    expect(focusAnchor.onPopup).toBe(true);
    expect(focusAnchor.activeSlot).toBe("sheet-content");

    const endControl = dialog.getByTestId("activity-classify-confirm");
    await endControl.scrollIntoViewIfNeeded();
    await expect(endControl).toBeInViewport({ ratio: 1 });

    const close = dialog.getByRole("button", { name: "Close" });
    await expect(close).toBeVisible();
    await close.click();
    await expect(dialog).toBeHidden();
  };

  test("opens the detail sheet at its top, full width and with a reachable Close after scrolling the table at mobile widths", async ({
    page,
  }) => {
    await expectTopAnchoredFullWidthSheet(page, 375, 667);
    await expectTopAnchoredFullWidthSheet(page, 412, 915);
  });

  test("keeps the detail sheet capped at max-w-sm at 1280x800", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");
    const row = page.getByTestId("activity-row").first();
    await row.getByTestId("activity-row-open").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const dialogBox = await boxOf(dialog);
    expect(Math.abs(dialogBox.width - 384)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.x + dialogBox.width - 1280)).toBeLessThanOrEqual(
      1,
    );
  });
});
