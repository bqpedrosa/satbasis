import { expect, test } from "@playwright/test";
import type { SelfTransferInEvent, SelfTransferOutEvent } from "@satbasis/core";
import { DEMO_WALLET_DESCRIPTOR } from "@satbasis/core/fixtures";
import { eventBase, HOUR_MS, SEED_AT, seededSource } from "./activity-helpers";
import { seedLedgerRows } from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";

test.describe("activity screen", () => {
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
