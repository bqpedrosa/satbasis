import { expect, type Page, test } from "@playwright/test";
import type { Source } from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_CHAIN_FIRST_ADDRESS,
  DEMO_CHAIN_LEGACY_FIRST_ADDRESS,
  DEMO_CHAIN_NESTED_FIRST_ADDRESS,
  DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
  DEMO_SECOND_ACCOUNT_DESCRIPTOR,
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { countAddressRowsForWallet } from "./chain-state-helpers";
import { readStoreRows } from "./indexed-db";
import {
  addWallet,
  boxOf,
  expandImportReports,
  expandUnrecognisedSummary,
  gotoAt,
  scrollTable,
  seedLedgerRows,
  tableContainer,
  waitForStoredRows,
} from "./ledger-helpers";
import { expectPinnedSeparator } from "./pinned-separator-helpers";
import { gotoSettled, reloadSettled } from "./settle";
import {
  addStrikeKey,
  findSourceId,
  readStoredKey,
} from "./strike-key-helpers";
import {
  addWalletAccountAndScan,
  chooseWalletAccountType,
  openWalletDescriptorIntake,
} from "./wallet-account-helpers";
import { closeWalletPanel, openWalletPanel } from "./wallet-panel-helpers";

const ZPUB =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";
const XPUB =
  "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V";
const YPUB =
  "ypub6XR9pJPUsVBFKweLeV85HtwdxjjmKEuUr6djm9mNdkh47X7ASsD6byaXFotRAKByFoWgSzCuoTjaYdrv2yoJroLAPtBuHFjVm5vNmhyNehE";
const CORRUPTED =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYt";

const openAddFlow = async (page: Page) => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();
};

const chooseIntake = async (page: Page, name: string) => {
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name }).click();
};

const chooseNewAccount = async (page: Page) => {
  await page.getByTestId("strike-account-select").click();
  await page.getByRole("option", { name: "New account" }).click();
};

const addStatement = async (page: Page, name: string, text: string) => {
  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name,
      mimeType: "text/csv",
      buffer: Buffer.from(text),
    },
  ]);
};

const statementFiles = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `statement-${index + 1}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(STRIKE_CSV_STATEMENT),
  }));

const popupScrollTop = async (page: Page): Promise<number> =>
  page.getByTestId("add-source-dialog").evaluate((dialog) => {
    dialog.scrollTop = 100;

    return dialog.scrollTop;
  });

const pinnedSeedSource = (id: string, label: string): Source => ({
  id,
  createdAt: Date.UTC(2024, 7, 1),
  updatedAt: Date.UTC(2024, 7, 1),
  kind: "strike",
  label,
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

const dialogMetrics = async (page: Page) =>
  page.getByTestId("add-source-dialog").evaluate((dialog) => {
    const body = dialog.querySelector("[data-slot='dialog-body']");

    return {
      clientHeight: dialog.clientHeight,
      scrollHeight: dialog.scrollHeight,
      clientWidth: dialog.clientWidth,
      scrollWidth: dialog.scrollWidth,
      bodyClientHeight: body?.clientHeight ?? 0,
      bodyScrollHeight: body?.scrollHeight ?? 0,
    };
  });

const assertWalletIntakeViewport = async (
  page: Page,
  viewport: { width: number; height: number },
) => {
  await page.setViewportSize(viewport);
  await openWalletDescriptorIntake(page);

  const disclosure = page.getByRole("button", {
    name: "How do I know my account type?",
  });

  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await disclosure.click();
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");

  const group = page.getByRole("group", { name: "Account type" });
  const action = page.getByTestId("wallet-descriptor-submit");

  await expect(group).toBeVisible();
  await expect(action).toBeInViewport({ ratio: 1 });

  const metrics = await page
    .getByTestId("add-source-dialog")
    .evaluate((dialog) => {
      const body = dialog.querySelector("[data-slot='dialog-body']");
      const fieldset = dialog.querySelector(
        "[data-testid='wallet-account-type-group']",
      );
      const bodyRect = body?.getBoundingClientRect();
      const groupRect = fieldset?.getBoundingClientRect();
      const labels = Array.from(
        dialog.querySelectorAll(
          "[data-testid='wallet-account-type-group'] label",
        ),
      ).map((label) => {
        const text = label.querySelector("span");
        const labelRect = label.getBoundingClientRect();
        const textRect = text?.getBoundingClientRect();

        return {
          clipped: text === null || text.scrollWidth > text.clientWidth + 1,
          overflowWrap:
            text === null ? "" : getComputedStyle(text).overflowWrap,
          withinBody:
            bodyRect !== undefined &&
            labelRect.left >= bodyRect.left - 1 &&
            labelRect.right <= bodyRect.right + 1 &&
            textRect !== undefined &&
            textRect.left >= bodyRect.left - 1 &&
            textRect.right <= bodyRect.right + 1,
        };
      });

      return {
        bodyOverflow: body === null ? 1 : body.scrollWidth - body.clientWidth,
        dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        groupWithinBody:
          bodyRect !== undefined &&
          groupRect !== undefined &&
          groupRect.left >= bodyRect.left - 1 &&
          groupRect.right <= bodyRect.right + 1,
        labels,
      };
    });

  expect(metrics.dialogOverflow).toBeLessThanOrEqual(0);
  expect(metrics.bodyOverflow).toBeLessThanOrEqual(0);
  expect(metrics.groupWithinBody).toBe(true);
  expect(metrics.labels).toHaveLength(4);

  for (const label of metrics.labels) {
    expect(label.clipped).toBe(false);
    expect(label.withinBody).toBe(true);
    expect(["anywhere", "break-word"]).toContain(label.overflowWrap);
  }
};

test.describe("sources screen", () => {
  test("lists every configured source", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await gotoSettled(page, "/sources");

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Strike account")).toBeVisible();
    await expect(page.getByText("Wallet").first()).toBeVisible();
    await expect(page.getByText("Passport")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("does not scroll the page sideways", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await gotoSettled(page, "/sources");

    await expect(page.getByTestId("source-row")).toHaveCount(3);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("adds a strike key without ever putting it on the page", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill("Strike live");
    await page.getByTestId("strike-key-input").fill(apiKey);
    await page.getByTestId("strike-key-submit").click();

    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
    await expect(page.getByTestId("source-row")).toHaveCount(4);
    await expect(page.getByText("Strike live")).toBeVisible();
    expect(await page.content()).not.toContain(apiKey);
  });

  test("adds a second statement to the account without adding a source", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");

    await expect(page.getByTestId("strike-account-select")).toContainText(
      "Strike",
    );
    await expect(page.getByTestId("source-label-input")).toHaveCount(0);

    await addStatement(
      page,
      "2026-09 Account Statement.csv",
      STRIKE_CSV_STATEMENT,
    );
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await reloadSettled(page);
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "2026-inflows.csv", STRIKE_CSV_INFLOWS);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("3 imported");

    await gotoSettled(page, "/activity");

    for (const amount of ["+₿0.00012345", "+₿0.00000042", "+₿0.00067890"]) {
      const row = page.getByTestId("activity-row").filter({ hasText: amount });

      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Strike");
    }

    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });

  test("stores a strike key on this device only after opting in", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill("Strike no opt-in");
    await page.getByTestId("strike-key-input").fill(apiKey);
    await page.getByTestId("strike-key-submit").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    const defaultId = await findSourceId(page, "Strike no opt-in");

    if (defaultId === null) {
      throw new Error("the source was not persisted");
    }

    expect(await readStoredKey(page, defaultId)).toBeNull();

    await reloadSettled(page);

    expect(await readStoredKey(page, defaultId)).toBeNull();

    await openAddFlow(page);
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill("Strike stored");
    await page.getByTestId("strike-key-input").fill(apiKey);
    await page.getByTestId("strike-key-opt-in").click();
    await expect(
      page.getByText(
        /kept on this device.*\.satbasis backup.*passphrase-encrypted/i,
      ),
    ).toBeVisible();
    await page.getByTestId("strike-key-submit").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    const storedId = await findSourceId(page, "Strike stored");

    if (storedId === null) {
      throw new Error("the source was not persisted");
    }

    expect(await readStoredKey(page, storedId)).toBe(apiKey);

    await reloadSettled(page);

    expect(await readStoredKey(page, storedId)).toBe(apiKey);
  });

  test("derives a zpub, scans it and reports each chain's boundary", async ({
    page,
  }) => {
    await openWalletDescriptorIntake(page);
    await chooseWalletAccountType(page, "Native segwit (BIP84) · bc1q…");
    await page.getByTestId("source-label-input").fill("Ledger");
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-scan")).toBeVisible();
    await expect(page.getByTestId("wallet-results")).toBeVisible();
    await expect(page.getByTestId("wallet-scan-done")).toContainText(
      "4 UTXOs found",
    );
    await expect(page.getByTestId("wallet-chain-external")).toContainText(
      "2 used",
    );
    await expect(page.getByTestId("wallet-boundary-external")).toContainText(
      "may hold funds",
    );
    await expect(page.getByTestId("wallet-boundary-internal")).toContainText(
      "Walked to the end of this chain's activity.",
    );

    await page.getByTestId("wallet-scan-done-button").click();

    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await expect(row).toContainText("Wallet");
    await expect(row).toContainText("Active");
    await expect(row).not.toContainText("Never");
  });

  // Pacing is proved by the walk seam's unit tests, not here: DEMO_CHAIN_ANSWERS
  // fits one relay window, so this scenario passes with or without pacing.
  test("clicking a wallet opens its holdings panel", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await row.getByRole("button", { name: "Open details for Ledger" }).click();
    await expect(page.getByTestId("source-details-drawer")).toBeVisible();
    await expect(page.getByTestId("wallet-utxo-row").first()).toBeVisible();
    await expect(page.getByTestId("wallet-utxo-row").first()).toContainText(
      ":",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "135,000 sats",
    );
  });

  test("syncs a stored wallet and proves the boundary gap", async ({
    page,
  }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("source-label-input").fill("Ledger");
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-results")).toBeVisible();
    await page.getByTestId("wallet-scan-done-button").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await expect(
      page.getByRole("columnheader", { name: "Found at its addresses" }),
    ).toHaveCount(0);
    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "20 addresses",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "2 outputs",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "135,000 sats",
    );
    await closeWalletPanel(page);
    await expect(row.getByTestId("wallet-scan-extend")).toBeVisible();

    await row.getByTestId("wallet-scan-now").click();
    await expect(row.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });
    await expect(row).toContainText("Active");
    await expect(row.getByTestId("wallet-scan-extend")).toHaveCount(0);
    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "40 addresses",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "2 outputs",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "135,000 sats",
    );
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("40 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("the 20-address gap is proven");
    await closeWalletPanel(page);
  });

  test("C6 — states the depth and boundary per chain across a reload and clears the press once proven", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await openWalletPanel(page);
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("20 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("the last address was in use");
    await expect(
      page.getByTestId("wallet-chain-internal-coverage"),
    ).toContainText("the 20-address gap is proven");
    await closeWalletPanel(page);
    await expect(row.getByTestId("wallet-scan-extend")).toBeVisible();

    await reloadSettled(page);

    const reloaded = page
      .getByTestId("source-row")
      .filter({ hasText: "Ledger" });

    await expect(reloaded.getByTestId("wallet-scan-extend")).toBeVisible();
    await openWalletPanel(page);
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("20 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("the last address was in use");
    await closeWalletPanel(page);

    await reloaded.getByTestId("wallet-scan-extend").click();
    await expect(page.getByTestId("wallet-extension-answer")).toBeVisible({
      timeout: 15_000,
    });
    await expect(reloaded.getByTestId("wallet-scan-extend")).toHaveCount(0, {
      timeout: 15_000,
    });
    await openWalletPanel(page);
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("40 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("the 20-address gap is proven");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("range covered");
    await closeWalletPanel(page);
  });

  test("keeps a wallet row inside the five-column table without horizontal scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1720, height: 720 });
    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await expect(
      page.getByRole("columnheader", { name: "Found at its addresses" }),
    ).toHaveCount(0);
    await expect(page.getByRole("columnheader")).toHaveCount(5);

    const layout = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll("[data-testid='source-row']"),
      );
      const walletRow = rows.find((candidate) =>
        candidate.textContent?.includes("Ledger"),
      );
      const container = document.querySelector("[data-slot='table-container']");
      const actionElement = walletRow?.querySelector(
        "[data-testid='wallet-scan-now']",
      );
      const containerRect = container?.getBoundingClientRect();
      const actionRect = actionElement?.getBoundingClientRect();

      return {
        scrollWidth: container?.scrollWidth ?? 0,
        clientWidth: container?.clientWidth ?? 0,
        actionRight: actionRect?.right ?? 0,
        containerRight: containerRect?.right ?? 0,
      };
    });

    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.actionRight).toBeLessThanOrEqual(layout.containerRight);
    await expect(row.getByTestId("wallet-scan-now")).toBeVisible();

    await openWalletPanel(page);
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("External chain: 20 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-internal-coverage"),
    ).toContainText("Change chain: 20 addresses walked");
    await closeWalletPanel(page);
  });

  test("C9, C10 — shows a refused address and the coverage it reached in the wallet panel", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources?walletRefusal=1");
    await openAddFlow(page);
    await chooseIntake(page, "Wallet descriptor");
    await page.getByTestId("source-label-input").fill("Ledger");
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-results")).toBeVisible();
    await expect(page.getByTestId("wallet-scan-done")).toContainText(
      "these totals are a lower bound",
    );
    await expect(page.getByTestId("wallet-boundary-external")).toContainText(
      "An address could not be read",
    );
    await expect(page.getByTestId("wallet-boundary-internal")).toContainText(
      "Walked to the end of this chain's activity.",
    );

    await page.getByTestId("wallet-scan-done-button").click();

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await expect(row).toContainText("Active");
    await expect(row.getByTestId("source-error")).toContainText(
      "Some addresses could not be read",
    );
    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-panel-lower-bound")).toContainText(
      "these totals are a lower bound",
    );
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("19 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("the 20-address gap was not proven");
    await closeWalletPanel(page);
  });

  test("C18 — reads one history request per chunk per used address and stores every output", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const requests: string[] = [];
      (
        window as unknown as { __chainHistoryRequests: string[] }
      ).__chainHistoryRequests = requests;

      const original = window.fetch;
      window.fetch = (input, init) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;

        if (url.includes("/api/v1/chain/history")) {
          requests.push(url);
        }

        return original(input, init);
      };
    });

    const chainHistoryRequests = () =>
      page.evaluate(
        () =>
          (window as unknown as { __chainHistoryRequests: string[] })
            .__chainHistoryRequests,
      );

    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await page.evaluate(() => {
      (
        window as unknown as { __chainHistoryRequests: string[] }
      ).__chainHistoryRequests.length = 0;
    });

    await row.getByTestId("wallet-scan-now").click();

    await expect
      .poll(async () => {
        const requests = await chainHistoryRequests();

        return requests.filter((url) =>
          url.includes(`address=${DEMO_CHAIN_FIRST_ADDRESS}`),
        ).length;
      })
      .toBe(2);
    await expect(row.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    const requests = await chainHistoryRequests();
    const forFirstAddress = requests.filter((url) =>
      url.includes(`address=${DEMO_CHAIN_FIRST_ADDRESS}`),
    );

    expect(forFirstAddress).toHaveLength(2);
    expect(
      forFirstAddress.filter((url) => url.includes("cursor=")),
    ).toHaveLength(1);
    expect(requests.some((url) => url.includes("afterTxid"))).toBe(false);

    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "2 outputs",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "135,000 sats",
    );
    await closeWalletPanel(page);
  });
  test("keeps a long account key inside the dialog", async ({ page }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);

    const overflow = await page
      .getByTestId("add-source-dialog")
      .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("keeps the account type radio group and the dialog action in view at 375px", async ({
    page,
  }) => {
    await assertWalletIntakeViewport(page, { width: 375, height: 667 });
  });

  test("keeps the account type radio group and the dialog action in view at 412px", async ({
    page,
  }) => {
    await assertWalletIntakeViewport(page, { width: 412, height: 915 });
  });

  test("keeps a long rejected row inside the dialog", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);
    await page.getByTestId("strike-csv-submit").click();
    await waitForStoredRows(page, {
      store: "statements",
      fileName: "statement.csv",
    });

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expandUnrecognisedSummary(page, "report-unrecognised");

    const row = page.getByTestId("report-unrecognised-row").first();

    await expect(row).toBeVisible();
    await row.getByTestId("report-row-raw-toggle").click();
    await expect(row).toContainText("77777777-7777-4777-8777-777777777777");

    const overflow = await page
      .getByTestId("add-source-dialog")
      .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("asks before reading an xpub as a native segwit account", async ({
    page,
  }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("source-label-input").fill("Ledger");
    await expect(
      page.getByRole("radio", { name: "Native segwit (BIP84) · bc1q…" }),
    ).toBeChecked();
    await page.getByTestId("wallet-descriptor-input").fill(XPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-prefix-notice")).toBeVisible();
    await expect(page.getByTestId("wallet-scan")).toBeHidden();

    await page.getByTestId("wallet-prefix-confirm").click();
    await expect(page.getByTestId("wallet-prefix-confirm")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-results")).toBeVisible();

    await page.getByTestId("wallet-scan-done-button").click();

    await expect(page.getByTestId("source-row")).toHaveCount(4);
    await expect(
      page.getByRole("button", { name: "Open details for Ledger" }),
    ).toBeVisible();
  });

  test("adds a legacy account from an xpub and scans it", async ({ page }) => {
    const legacySourceId = await addWalletAccountAndScan(page, {
      label: "Old wallet",
      accountType: "Legacy (BIP44) · 1…",
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      confirmation: "Legacy (BIP44)",
    });

    await page
      .getByRole("button", { name: "Open details for Old wallet" })
      .click();
    await expect(page.getByTestId("source-wallet-panel")).toBeVisible();
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "1 output",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "50,000 sats",
    );
    await page.keyboard.press("Escape");

    const legacyRows = (
      await readStoreRows<{
        walletId: string;
        chain: number;
        index: number;
        address: string;
      }>(page, "addresses")
    ).filter((row) => row.walletId === legacySourceId);

    expect(
      legacyRows.find((row) => row.chain === 0 && row.index === 0)?.address,
    ).toBe(DEMO_CHAIN_LEGACY_FIRST_ADDRESS);
    expect(
      legacyRows
        .filter((row) => row.chain === 0)
        .every((row) => row.address.startsWith("1")),
    ).toBe(true);

    const storedLegacy = (
      await readStoreRows<{
        id: string;
        descriptor?: string;
        scriptType?: string;
      }>(page, "sources")
    ).find((row) => row.id === legacySourceId);

    expect(storedLegacy).toMatchObject({
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      scriptType: "p2pkh",
    });

    await reloadSettled(page);

    const reloadedRow = page
      .getByTestId("source-row")
      .filter({ hasText: "Old wallet" });

    await expect(reloadedRow).toBeVisible();
    await reloadedRow.getByTestId("wallet-scan-now").click();
    await expect(reloadedRow.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    const rescannedRows = (
      await readStoreRows<{
        walletId: string;
        chain: number;
        index: number;
        address: string;
      }>(page, "addresses")
    ).filter((row) => row.walletId === legacySourceId);

    expect(
      rescannedRows.find((row) => row.chain === 0 && row.index === 0)?.address,
    ).toBe(DEMO_CHAIN_LEGACY_FIRST_ADDRESS);
    expect(
      rescannedRows
        .filter((row) => row.chain === 0)
        .every((row) => row.address.startsWith("1")),
    ).toBe(true);
  });

  test("adds a nested segwit account from a ypub and scans it", async ({
    page,
  }) => {
    const nestedSourceId = await addWalletAccountAndScan(page, {
      label: "Nested wallet",
      accountType: "Nested segwit (BIP49) · 3…",
      descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
    });

    const nestedRows = (
      await readStoreRows<{
        walletId: string;
        chain: number;
        index: number;
        address: string;
      }>(page, "addresses")
    ).filter((row) => row.walletId === nestedSourceId);

    expect(
      nestedRows.find((row) => row.chain === 0 && row.index === 0)?.address,
    ).toBe(DEMO_CHAIN_NESTED_FIRST_ADDRESS);
    expect(
      nestedRows
        .filter((row) => row.chain === 0)
        .every((row) => row.address.startsWith("3")),
    ).toBe(true);

    const storedNested = (
      await readStoreRows<{
        id: string;
        descriptor?: string;
        scriptType?: string;
      }>(page, "sources")
    ).find((row) => row.id === nestedSourceId);

    expect(storedNested).toMatchObject({
      descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
      scriptType: "p2sh-p2wpkh",
    });

    await reloadSettled(page);
    await expect(
      page.getByTestId("source-row").filter({ hasText: "Nested wallet" }),
    ).toBeVisible();
  });

  test("adds a taproot account from an xpub and scans it", async ({ page }) => {
    const taprootSourceId = await addWalletAccountAndScan(page, {
      label: "Taproot wallet",
      accountType: "Taproot (BIP86) · bc1p…",
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      confirmation: "Taproot (BIP86)",
    });

    const taprootRows = (
      await readStoreRows<{
        walletId: string;
        chain: number;
        index: number;
        address: string;
      }>(page, "addresses")
    ).filter((row) => row.walletId === taprootSourceId);

    expect(
      taprootRows.find((row) => row.chain === 0 && row.index === 0)?.address,
    ).toBe(DEMO_CHAIN_TAPROOT_FIRST_ADDRESS);
    expect(
      taprootRows
        .filter((row) => row.chain === 0)
        .every((row) => row.address.startsWith("bc1p")),
    ).toBe(true);

    const storedTaproot = (
      await readStoreRows<{
        id: string;
        descriptor?: string;
        scriptType?: string;
      }>(page, "sources")
    ).find((row) => row.id === taprootSourceId);

    expect(storedTaproot).toMatchObject({
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      scriptType: "p2tr",
    });

    await reloadSettled(page);

    const reloadedRow = page
      .getByTestId("source-row")
      .filter({ hasText: "Taproot wallet" });

    await expect(reloadedRow).toBeVisible();
    await reloadedRow.getByTestId("wallet-scan-now").click();
    await expect(reloadedRow.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    await reloadedRow
      .getByRole("button", { name: "Open details for Taproot wallet" })
      .click();
    await expect(page.getByTestId("source-wallet-panel")).toBeVisible();
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "1 output",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "30,000 sats",
    );
  });

  test("refuses a nested segwit key as a native segwit account", async ({
    page,
  }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("source-label-input").fill("Ledger");
    await chooseWalletAccountType(page, "Native segwit (BIP84) · bc1q…");
    await page.getByTestId("wallet-descriptor-input").fill(YPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-descriptor-error")).toContainText(
      "does not match the Native segwit (BIP84) account",
    );
    await expect(page.getByTestId("wallet-scan")).toBeHidden();
  });

  test("refuses a key that fails its checksum", async ({ page }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("source-label-input").fill("Ledger");
    await page.getByTestId("wallet-descriptor-input").fill(CORRUPTED);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(page.getByTestId("wallet-descriptor-error")).toContainText(
      "did not pass its checksum",
    );
    await expect(page.getByTestId("wallet-scan")).toBeHidden();
  });

  test("refuses a label another source already uses", async ({ page }) => {
    await openWalletDescriptorIntake(page);
    await page.getByTestId("source-label-input").fill("  strike ");
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);
    await page.getByTestId("wallet-descriptor-submit").click();

    await expect(
      page.getByText("A source labelled Strike already exists."),
    ).toBeVisible();
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });

  test("imports csv exports and reports the unrecognised rows", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);

    await expect(page.getByTestId("sources-csv-count")).toContainText(
      "1 file ready",
    );
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expandUnrecognisedSummary(page, "report-unrecognised");
    const counts = page.getByTestId("report-counts").first();

    await expect(page.getByTestId("report-counts")).toHaveCount(1);
    await expect(counts).toContainText("5 imported");
    await expect(counts).toContainText("0 updated");
    await expect(counts).toContainText("2 skipped");
    await expect(counts).toContainText("0 duplicate");

    const unrecognised = page.getByTestId("report-unrecognised-row");

    await expect(unrecognised).toHaveCount(5);
    await expect(unrecognised.first()).toContainText("Line 9");
    await expect(unrecognised.first()).toContainText(
      "unrecognised transaction type",
    );
    await unrecognised.first().getByTestId("report-row-raw-toggle").click();
    await expect(unrecognised.first()).toContainText(
      "77777777-7777-4777-8777-777777777777",
    );

    await page.getByTestId("strike-csv-done").click();

    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });

  test("imports inbound rows and pairs one with the statement's send", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "2026-09 Account Statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_STATEMENT),
      },
      {
        name: "2026-inflows.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_INFLOWS),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expandUnrecognisedSummary(page, "report-unrecognised");

    const counts = page.getByTestId("report-counts");

    await expect(counts).toHaveCount(2);
    await expect(counts.nth(0)).toContainText("5 imported");
    await expect(counts.nth(0)).toContainText("2 skipped");
    await expect(counts.nth(1)).toContainText("3 imported");
    await expect(counts.nth(1)).toContainText("0 skipped");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(5);

    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-table")).toBeVisible();

    for (const amount of ["+₿0.00012345", "+₿0.00000042", "+₿0.00067890"]) {
      const row = page.getByTestId("activity-row").filter({ hasText: amount });

      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Transfer in");
      await expect(row).toContainText("Awaiting pairing");
      await expect(row).toContainText("Strike");
    }

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.01487199" })
      .getByTestId("activity-row-open")
      .click();
    await page.getByTestId("activity-link-candidate").click();
    await page.getByRole("option").filter({ hasText: "+₿0.00067890" }).click();
    await page.getByTestId("activity-link-confirm").click();

    await expect(
      page.getByTestId("activity-row").filter({ hasText: "-₿0.01487199" }),
    ).toContainText("Paired");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "+₿0.00067890" }),
    ).toHaveCount(0);

    await reloadSettled(page);

    await expect(
      page.getByTestId("activity-row").filter({ hasText: "-₿0.01487199" }),
    ).toContainText("Paired");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "+₿0.00067890" }),
    ).toHaveCount(0);
  });

  test("keeps an imported strike statement across a reload", async ({
    page,
  }) => {
    const statement = {
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(STRIKE_CSV_STATEMENT),
    };

    await gotoSettled(page, "/sources");

    const strikeRow = page
      .getByTestId("source-row")
      .filter({ has: page.getByText("Strike", { exact: true }) });
    const syncedAt = strikeRow.locator("td").nth(3);
    const stampBefore = await syncedAt.textContent();

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([statement]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect
      .poll(async () => (await syncedAt.textContent()) !== stampBefore)
      .toBe(true);

    await reloadSettled(page);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([statement]);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("0 imported");
    await expect(page.getByTestId("report-counts")).toContainText(
      "5 duplicates",
    );
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });

  const importStatementAccount = async (
    page: Page,
    label: string,
    text: string = STRIKE_CSV_STATEMENT,
  ) => {
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill(label);
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(text),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
  };

  const openStatements = async (page: Page, label: string) => {
    const row = page
      .getByTestId("source-row")
      .filter({ has: page.getByText(label, { exact: true }) });

    await row
      .getByRole("button", { name: `Open details for ${label}` })
      .click();
    await expect(page.getByTestId("source-details-drawer")).toBeVisible();
  };

  test("C15 — opens a source's statements and the entries it holds after an import, and keeps both across a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "September statement");

    await openStatements(page, "September statement");

    await expect(
      page.getByRole("heading", { name: "September statement" }),
    ).toBeVisible();
    await expect(page.getByTestId("statements-record")).toHaveCount(1);
    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "statement.csv",
    );
    await expect(page.getByTestId("statements-record-format")).toHaveText(
      "Strike statement",
    );
    await expect(page.getByTestId("statements-record-period")).toContainText(
      "Sep 1, 2026",
    );
    await expect(page.getByTestId("statements-record-imported")).toContainText(
      "Landed",
    );
    await expect(page.getByTestId("statements-entries")).toHaveText("4");

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await reloadSettled(page);
    await openStatements(page, "September statement");

    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "statement.csv",
    );
    await expect(page.getByTestId("statements-entries")).toHaveText("4");
  });

  test("C16 — keeps the rows a statement could not read after the import dialog closes", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "Unreadable rows");

    await openStatements(page, "Unreadable rows");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    const unreadableRows = page.getByTestId("statements-unrecognised-row");

    await expect(unreadableRows).toHaveCount(5);
    await expect(unreadableRows.first()).toContainText("Line 9");
    await expect(unreadableRows.first()).toContainText(
      "unrecognised transaction type",
    );
    await expect(unreadableRows.nth(2)).toContainText("unreadable amount");

    await page.keyboard.press("Escape");
    await reloadSettled(page);
    await openStatements(page, "Unreadable rows");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    await expect(page.getByTestId("statements-unrecognised-row")).toHaveCount(
      5,
    );
    await expect(
      page.getByTestId("statements-unrecognised-row").nth(2),
    ).toContainText("unreadable amount");
  });

  test("shows Statements alone for a Coinbase source with no API-key tab", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Coinbase statements");
    await page.getByTestId("source-label-input").fill("Coinbase drawer");
    await addStatement(page, "coinbase-transactions.csv", COINBASE_CSV_EXPORT);
    await page.getByTestId("coinbase-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await page.getByTestId("coinbase-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openStatements(page, "Coinbase drawer");

    const drawer = page.getByTestId("source-details-drawer");
    await expect(drawer.getByTestId("source-details-statements")).toBeVisible();
    await expect(drawer.getByTestId("source-details-tab-api-key")).toHaveCount(
      0,
    );
    await expect(
      drawer.getByTestId("source-details-tab-statements"),
    ).toHaveCount(0);
    await expect(drawer.getByRole("tablist")).toHaveCount(0);
    await expect(drawer).not.toContainText(
      "The Coinbase API key feed is not available yet.",
    );
  });

  test("adds a statement from inside the drawer and still lists it after a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");

    await expect(drawer.getByTestId("strike-account-select")).toHaveCount(0);
    await expect(drawer.getByTestId("source-label-input")).toHaveCount(0);
    await addStatement(page, "drawer-statement.csv", STRIKE_CSV_STATEMENT);
    await drawer.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "drawer-statement.csv",
    );

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await reloadSettled(page);
    await openStatements(page, "Strike");

    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "drawer-statement.csv",
    );
  });

  test("source details drawer spans the mobile viewport and caps at 42rem on desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");

    await expect
      .poll(async () => (await drawer.boundingBox())?.width)
      .toBe(375);
    await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 720 });
    await openStatements(page, "Strike");

    await expect
      .poll(async () => (await drawer.boundingBox())?.width)
      .toBe(672);
    await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(608);
  });

  test("drawer tabs show a pointer cursor on hover", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    for (const testId of [
      "source-details-tab-statements",
      "source-details-tab-api-key",
    ]) {
      const tab = page.getByTestId(testId);
      await tab.hover();
      await expect
        .poll(async () =>
          tab.evaluate((element) => getComputedStyle(element).cursor),
        )
        .toBe("pointer");
    }
  });

  test("entries block clears the add form footer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");
    const entries = page.getByTestId("statements-entries");
    await expect(entries).toBeVisible();

    const footerBox = await drawer
      .locator('[data-slot="dialog-footer"]')
      .boundingBox();
    const entriesBox = await entries.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(entriesBox).not.toBeNull();
    if (footerBox === null || entriesBox === null) {
      throw new Error("drawer footer or entries count has no box");
    }
    expect(entriesBox.y).toBeGreaterThan(footerBox.y + footerBox.height);
    expect(
      entriesBox.y - (footerBox.y + footerBox.height),
    ).toBeGreaterThanOrEqual(32);
  });

  test("shows a key added via Add source in the drawer API Key tab and removes it to the no-key state", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Drawer key",
      apiKey,
      optIn: true,
      newAccount: true,
    });

    await openStatements(page, "Drawer key");
    await page.getByRole("tab", { name: "API Key" }).click();

    await expect(page.getByTestId("source-api-key-state")).toHaveText(
      "A key is kept on this device for this account.",
    );
    await expect(page.getByTestId("source-api-key-add")).toBeDisabled();
    await expect(page.getByTestId("source-api-key-masked")).toBeVisible();
    await expect(page.getByTestId("source-api-key-masked")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Delete API Key" }),
    ).toBeVisible();
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await page.getByRole("button", { name: "Delete API Key" }).click();
    await expect(
      page.getByTestId("source-api-key-remove-dialog"),
    ).toBeVisible();
    await page.getByTestId("source-api-key-remove-confirm").click();

    await expect(page.getByTestId("source-api-key-state")).toHaveText(
      "No key is kept for this account.",
    );
    await expect(page.getByTestId("source-api-key-add")).toBeEnabled();
    expect(await readStoredKey(page, sourceId)).toBeNull();
  });

  test("source details drawer scrolls a tall record to its last skipped row", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    const [header] = STRIKE_CSV_STATEMENT.split("\n");
    const tallStatement = [
      header,
      "11111111-1111-4111-8111-111111111111,Sep 01 2026 09:15:20,Completed,Purchase,-42.50,,0.00063331,,,67107.74,",
      ...Array.from({ length: 40 }, (_, index) =>
        [
          `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`,
          "Sep 17 2026 09:15:20",
          "Completed",
          "Transfer",
          "-65.00",
          "",
          "0.00097336",
          "",
          "",
          "66778.99",
          "",
        ].join(","),
      ),
    ].join("\n");

    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "Tall statement", tallStatement);

    await openStatements(page, "Tall statement");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    const skippedRows = page.getByTestId("statements-unrecognised-row");
    await expect(skippedRows).toHaveCount(40);
    await expect(page.getByTestId("statements-entries")).toBeVisible();
    await expect(page.locator('[data-slot="sheet-title"]')).toBeVisible();
    await expect(
      page.getByText(
        "Each file that landed on this device, and the entries the account holds today.",
      ),
    ).toBeVisible();

    const drawerBody = page.getByTestId("source-details-drawer-body");
    const lastSkippedRow = skippedRows.last();
    const beforeOverflow = await drawerBody.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(beforeOverflow.scrollHeight).toBeGreaterThan(
      beforeOverflow.clientHeight,
    );

    const drawer = page.getByTestId("source-details-drawer");
    const drawerBox = await drawer.boundingBox();
    const entriesBox = await page
      .getByTestId("statements-entries")
      .boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(entriesBox).not.toBeNull();
    if (drawerBox === null || entriesBox === null) {
      throw new Error("drawer or entries count has no box");
    }
    expect(drawerBox.height).toBeLessThanOrEqual(600);
    expect(entriesBox.y).toBeGreaterThanOrEqual(drawerBox.y);
    expect(entriesBox.y + entriesBox.height).toBeLessThanOrEqual(
      drawerBox.y + drawerBox.height,
    );

    const statementsReceivedBox = await page
      .getByText("Statements received", { exact: true })
      .boundingBox();
    expect(statementsReceivedBox).not.toBeNull();
    if (statementsReceivedBox === null) {
      throw new Error("Statements received label has no box");
    }
    expect(
      statementsReceivedBox.y - (entriesBox.y + entriesBox.height),
    ).toBeGreaterThanOrEqual(20);

    const bodyBefore = await drawerBody.boundingBox();
    const lastBefore = await lastSkippedRow.boundingBox();
    expect(bodyBefore).not.toBeNull();
    expect(lastBefore).not.toBeNull();
    if (bodyBefore === null || lastBefore === null) {
      throw new Error("drawer body or last skipped row has no box");
    }
    expect(lastBefore.y + lastBefore.height).toBeGreaterThan(
      bodyBefore.y + bodyBefore.height,
    );

    await drawerBody.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });

    const bodyAfter = await drawerBody.boundingBox();
    const lastAfter = await lastSkippedRow.boundingBox();
    expect(bodyAfter).not.toBeNull();
    expect(lastAfter).not.toBeNull();
    if (bodyAfter === null || lastAfter === null) {
      throw new Error("drawer body or last skipped row has no box");
    }
    expect(lastAfter.y).toBeGreaterThanOrEqual(bodyAfter.y);
    expect(lastAfter.y + lastAfter.height).toBeLessThanOrEqual(
      bodyAfter.y + bodyAfter.height + 1,
    );

    await expect(page.locator('[data-slot="sheet-title"]')).toBeVisible();
  });

  test("adds a key to the account that already holds statements", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_STATEMENT),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openAddFlow(page);
    await chooseIntake(page, "Strike API key");
    await expect(page.getByTestId("strike-account-select")).toContainText(
      "Strike",
    );
    await page.getByTestId("strike-key-input").fill(apiKey);
    await page.getByTestId("strike-key-opt-in").click();
    await page.getByTestId("strike-key-submit").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    const sourceId = await findSourceId(page, "Strike");

    expect(sourceId).not.toBeNull();
    await expect.poll(() => readStoredKey(page, sourceId ?? "")).toBe(apiKey);
  });

  test("refuses to remove the account that owns ledger entries", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await page
      .getByRole("button", { name: "Remove Strike", exact: true })
      .click();

    await expect(page.getByTestId("remove-source-dialog")).toContainText(
      "The ledger keeps them, with your notes and pairings.",
    );
    await expect(page.getByTestId("remove-source-dialog")).toContainText(
      "still holds 27 ledger entries",
    );
    await expect(page.getByTestId("remove-source-confirm")).toHaveCount(0);

    await page.getByRole("button", { name: "Keep source" }).click();
    await reloadSettled(page);

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Strike", { exact: true })).toHaveCount(1);
  });

  test("removes a source that owns no entries, with its stored key", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Strike removable",
      apiKey,
      optIn: true,
      newAccount: true,
    });

    expect(await readStoredKey(page, sourceId)).toBe(apiKey);
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    await page
      .getByRole("button", { name: "Remove Strike removable", exact: true })
      .click();

    await expect(page.getByTestId("remove-source-revoke")).toBeVisible();
    await expect(page.getByTestId("remove-source-confirm")).toBeVisible();

    await page.getByTestId("remove-source-confirm").click();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Strike removable")).toHaveCount(0);
    await expect.poll(() => readStoredKey(page, sourceId)).toBeNull();

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByTestId("settings-preferences")).toBeVisible();
    await expect(page.getByTestId("settings-strike-key")).toHaveCount(0);
  });

  test("removes a scanned wallet's chain state and scans it again on a re-add", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await addWallet(page, {
      label: "Ledger unused",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
    });
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    const sourceId = await findSourceId(page, "Ledger unused");

    if (sourceId === null) {
      throw new Error("the scanned wallet was not persisted");
    }

    expect(await countAddressRowsForWallet(page, sourceId)).toBeGreaterThan(0);

    await page
      .getByRole("button", { name: "Remove Ledger unused", exact: true })
      .click();
    await expect(page.getByTestId("remove-source-confirm")).toBeVisible();
    await page.getByTestId("remove-source-confirm").click();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Ledger unused", { exact: true })).toHaveCount(
      0,
    );
    await expect.poll(() => countAddressRowsForWallet(page, sourceId)).toBe(0);

    await addWallet(page, {
      label: "Ledger unused",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
    });

    const readdedId = await findSourceId(page, "Ledger unused");

    if (readdedId === null) {
      throw new Error("the re-added wallet was not persisted");
    }

    expect(readdedId).not.toBe(sourceId);
    await expect
      .poll(() => countAddressRowsForWallet(page, readdedId))
      .toBeGreaterThan(0);
  });

  test("persists a source of every intake kind across a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");

    await openAddFlow(page);
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill("Strike live");
    await page
      .getByTestId("strike-key-input")
      .fill("fake-strike-key-for-tests");
    await page.getByTestId("strike-key-submit").click();
    await waitForStoredRows(page, { store: "sources", label: "Strike live" });
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await chooseNewAccount(page);
    await page.getByTestId("source-label-input").fill("Strike export");
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "strike-h1.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("date,amount,btc\n2024-01-01,100,0.001\n"),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();
    await waitForStoredRows(page, {
      store: "statements",
      fileName: "strike-h1.csv",
    });
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openAddFlow(page);
    await chooseIntake(page, "Coinbase statements");
    await page.getByTestId("source-label-input").fill("Coinbase export");
    await addStatement(page, "coinbase-transactions.csv", COINBASE_CSV_EXPORT);
    await page.getByTestId("coinbase-csv-submit").click();
    await waitForStoredRows(page, {
      store: "statements",
      fileName: "coinbase-transactions.csv",
    });
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await page.getByTestId("coinbase-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openAddFlow(page);
    await chooseIntake(page, "Wallet descriptor");
    await page.getByTestId("source-label-input").fill("Ledger");
    await page.getByTestId("wallet-descriptor-input").fill(ZPUB);
    await page.getByTestId("wallet-descriptor-submit").click();
    await expect(page.getByTestId("wallet-results")).toBeVisible();
    await page.getByTestId("wallet-scan-done-button").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect(page.getByTestId("source-row")).toHaveCount(7);

    await reloadSettled(page);

    await expect(page.getByTestId("source-row")).toHaveCount(7);
    await expect(page.getByText("Strike live", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Strike export", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Coinbase export", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Ledger", { exact: true })).toBeVisible();
  });

  test("persists a removal across a reload", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page
      .getByRole("button", { name: "Remove Passport", exact: true })
      .click();
    await page.getByTestId("remove-source-confirm").click();
    await expect(page.getByTestId("source-row")).toHaveCount(2);

    await reloadSettled(page);

    await expect(page.getByTestId("source-row")).toHaveCount(2);
    await expect(page.getByText("Passport", { exact: true })).toHaveCount(0);
  });

  test("keeps the import action in view with eight statements chosen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page
      .getByTestId("sources-csv-input")
      .setInputFiles(statementFiles(8));

    await expect(page.getByTestId("sources-csv-count")).toContainText(
      "8 files ready",
    );

    const chosen = await dialogMetrics(page);

    expect(await popupScrollTop(page)).toBe(0);
    await expect(page.getByTestId("strike-csv-submit")).toBeInViewport({
      ratio: 1,
    });

    const chosenFiles = await page
      .getByTestId("sources-csv-files")
      .evaluate((list) => ({
        clientHeight: list.clientHeight,
        scrollHeight: list.scrollHeight,
      }));

    expect(chosenFiles.clientHeight).toBeLessThanOrEqual(160);
    expect(chosenFiles.scrollHeight).toBeGreaterThan(chosenFiles.clientHeight);
    expect(chosen.scrollHeight - chosen.clientHeight).toBeLessThanOrEqual(0);

    await page.getByTestId("strike-csv-submit").click();
    await waitForStoredRows(page, { store: "statements", count: 8 });
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expect(page.getByTestId("strike-csv-done")).toBeInViewport({
      ratio: 1,
    });

    const report = await dialogMetrics(page);

    expect(report.bodyScrollHeight).toBeGreaterThan(report.bodyClientHeight);
    expect(report.scrollWidth - report.clientWidth).toBeLessThanOrEqual(0);
    expect(await popupScrollTop(page)).toBe(0);
  });

  test("keeps the close button clickable after the body scrolls to its end", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page
      .getByTestId("sources-csv-input")
      .setInputFiles(statementFiles(8));
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();

    const body = page.locator("[data-slot='dialog-body']");
    const scrolled = await body.evaluate((element) => {
      element.scrollTop = element.scrollHeight;

      return {
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
      };
    });

    expect(scrolled.scrollHeight).toBeGreaterThan(scrolled.clientHeight);
    expect(scrolled.scrollTop).toBeGreaterThan(0);

    await expect(page.locator("[data-slot='dialog-title']")).toBeInViewport({
      ratio: 1,
    });
    await expect(
      page.locator("[data-slot='dialog-description']"),
    ).toBeInViewport({ ratio: 1 });

    const close = page.getByRole("button", { name: "Close" });

    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
  });

  test("expands a file's rows and reveals a raw row from the keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();

    const toggle = page.getByTestId("report-file-toggle").first();

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("report-summary-unreadable")).toContainText(
      "5 rows couldn't be read",
    );
    await expect(page.getByTestId("report-counts")).toHaveCount(0);

    await toggle.click();

    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(0);

    const summary = page.getByTestId("report-unrecognised").first();

    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(5);

    const rawToggle = page.getByTestId("report-row-raw-toggle").first();

    await rawToggle.focus();
    await page.keyboard.press("Enter");

    await expect(rawToggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByTestId("report-unrecognised-row").first(),
    ).toContainText("77777777-7777-4777-8777-777777777777");

    await expect(page.getByTestId("strike-csv-done")).toBeInViewport({
      ratio: 1,
    });

    const overflow = await page
      .getByTestId("add-source-dialog")
      .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("pins the label column at the left edge after scrolling at 375px", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/sources");

    const container = tableContainer(page);
    const row = page.getByTestId("source-row").first();
    const pinnedCell = row.locator("td").first();
    const laterCell = row.locator("td").nth(2);
    const pinnedHead = page.locator("th").first();
    const laterBefore = (await boxOf(laterCell)).x;
    const containerBefore = await boxOf(container);

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedHeadAfter = await boxOf(pinnedHead);
    const pinnedCellAfter = await boxOf(pinnedCell);
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedCellAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(pinnedHeadAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
    expect(containerBefore.x).toBe(containerAfter.x);
    await expectPinnedSeparator(pinnedHead);
    await expectPinnedSeparator(pinnedCell);
  });

  test("pins the label column at a non-mobile overflowing width", async ({
    page,
  }) => {
    await gotoAt(page, 768, 720, "/sources");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);

    const row = page.getByTestId("source-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedAfter = await boxOf(row.locator("td").first());
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedAfter.x - containerAfter.x)).toBeLessThanOrEqual(2);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
  });

  test("leaves the full sources table visible without scrolling at 1280px", async ({
    page,
  }) => {
    await seedLedgerRows(page, {
      sources: [
        pinnedSeedSource("src_plain_strike", "Strike account"),
        pinnedSeedSource("src_plain_cold", "Cold storage"),
        pinnedSeedSource("src_plain_passport", "Passport"),
      ],
    });
    await gotoAt(page, 1280, 720, "/sources");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    const containerBox = await boxOf(container);
    const heads = page.locator("th");

    await expect(heads).toHaveCount(5);
    for (const index of [0, 1, 2, 3, 4]) {
      const headBox = await boxOf(heads.nth(index));

      expect(headBox.x).toBeGreaterThanOrEqual(containerBox.x - 1);
      expect(headBox.x + headBox.width).toBeLessThanOrEqual(
        containerBox.x + containerBox.width + 1,
      );
    }
    await expect(page.getByTestId("source-remove").first()).toBeVisible();
    await expect(page.getByTestId("source-open-details").first()).toBeVisible();
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(
      page.getByTestId("source-row").first().locator("td").first(),
    );
  });

  test("shows the full long label in a tooltip on hover and focus only when it overflows", async ({
    page,
  }) => {
    const longLabel = "A very long source label that keeps going past the cap";
    const fittingLabel = "Long but fits";

    await seedLedgerRows(page, {
      sources: [
        pinnedSeedSource("src_pinned_long", longLabel),
        pinnedSeedSource("src_pinned_short", "Short"),
        pinnedSeedSource("src_pinned_fitting", fittingLabel),
      ],
    });
    await gotoAt(page, 375, 667, "/sources");

    const tooltip = page.locator("[data-slot='tooltip-content']");
    const shortButton = page
      .getByTestId("source-row")
      .filter({ hasText: "Short" })
      .getByTestId("source-open-details");
    const fittingButton = page
      .getByTestId("source-row")
      .filter({ hasText: fittingLabel })
      .getByTestId("source-open-details");
    const longButton = page
      .getByTestId("source-row")
      .filter({ hasText: longLabel })
      .getByTestId("source-open-details");

    await shortButton.hover();
    await expect(tooltip).toHaveCount(0);

    await fittingButton.hover();
    await expect(tooltip).toHaveCount(0);

    await longButton.hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(longLabel);

    await page.mouse.move(0, 0);
    await expect(tooltip).toHaveCount(0);

    await longButton.focus();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(longLabel);
  });
});
