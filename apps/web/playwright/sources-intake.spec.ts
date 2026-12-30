import { expect, type Page, test } from "@playwright/test";
import {
  COINBASE_CSV_EXPORT,
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_CHAIN_FIRST_ADDRESS,
  DEMO_CHAIN_LEGACY_FIRST_ADDRESS,
  DEMO_CHAIN_NESTED_FIRST_ADDRESS,
  DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { readStoreRows } from "./indexed-db";
import {
  addWallet,
  expandImportReports,
  expandUnrecognisedSummary,
  waitForStoredRows,
} from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";
import {
  addStatement,
  chooseIntake,
  chooseNewAccount,
  openAddFlow,
} from "./sources-helpers";
import { findSourceId, readStoredKey } from "./strike-key-helpers";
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
});
