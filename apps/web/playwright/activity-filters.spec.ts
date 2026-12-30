import { expect, test } from "@playwright/test";
import type {
  AcquisitionEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "@satbasis/core";
import {
  eventBase,
  HOUR_MS,
  SEED_AT,
  seededSource,
  sourceCellOf,
} from "./activity-helpers";
import { seedLedgerRows } from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";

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
});
