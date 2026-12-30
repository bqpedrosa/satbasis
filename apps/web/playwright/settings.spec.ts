import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import messages from "../messages/en.json";
import { DATABASE_NAME, DEMO_SEEDED_KEY } from "../src/lib/db/database-names";
import {
  REAL_ONLY_EVENT_ID,
  REAL_ONLY_SOURCE_ID,
  readStoreRows,
  seedRealSentinelRows,
} from "./indexed-db";
import { seedLedgerRows, skipDemoSeed } from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";
import { slowClear } from "./slow-clear";
import { addStrikeKey, readStoredKey } from "./strike-key-helpers";

const chooseCurrency = async (page: Page, name: string) => {
  await page.getByTestId("settings-currency").click();
  await page.getByRole("option", { name }).click();
};

const openAdvanced = async (page: Page) => {
  await page.getByTestId("settings-advanced-disclosure").click();
};

const SETTINGS_VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 412, height: 915 },
  { width: 700, height: 800 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1280, height: 720 },
] as const;

test.describe("settings screen", () => {
  test("persists the display currency across a reload", async ({ page }) => {
    await gotoSettled(page, "/settings");

    await chooseCurrency(page, "Euro (EUR)");
    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );

    await reloadSettled(page);

    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );
  });

  test("applies the display currency to the home screen", async ({ page }) => {
    await gotoSettled(page, "/settings");
    await chooseCurrency(page, "Euro (EUR)");

    await gotoSettled(page, "/");

    await expect(page.getByTestId("price-spot")).toContainText("€");
  });

  test("renders the static deployment copy for the same-origin relay and upstream defaults", async ({
    page,
  }) => {
    await gotoSettled(page, "/settings");
    await openAdvanced(page);

    const card = page.getByTestId("settings-deployment");

    await expect(card).toContainText("Relay endpoint");
    await expect(card).toContainText("/api on this origin");
    await expect(card).toContainText("Node endpoint");
    await expect(card).toContainText(
      "mempool.space unless CHAIN_UPSTREAM_BASE_URL is set",
    );
    await expect(card).toContainText("Price provider");
    await expect(card).toContainText(
      "mempool.space unless PRICE_PROVIDER_BASE_URL is set",
    );
    await expect(card).toContainText("FX provider");
    await expect(card).toContainText(
      "Frankfurter unless FX_PROVIDER_BASE_URL is set",
    );
    await expect(card).not.toContainText("Configured by the relay");
  });

  test("renders the privacy card and the legal disclaimer once", async ({
    page,
  }) => {
    await gotoSettled(page, "/settings");

    const card = page.getByTestId("settings-privacy");

    await expect(card).toBeVisible();
    await expect(card).toContainText("Your data & privacy");
    await expect(card).toContainText(
      "What leaves this device and what stays on it.",
    );
    await expect(page.getByTestId("settings-privacy-statement")).toContainText(
      "it can see which addresses you query and nothing else",
    );
    await expect(page.getByTestId("settings-privacy-legal")).toHaveCount(1);
    await expect(page.getByTestId("settings-privacy-legal")).toContainText(
      "not financial, tax, or legal advice",
    );
    await expect(
      page.getByText(/^satbasis is a local-first portfolio/),
    ).toHaveCount(1);
    await expect(page.getByTestId("settings-trust")).toHaveCount(0);
    await expect(page.getByTestId("settings-trust-instance")).toHaveCount(0);
    await expect(page.getByTestId("settings-trust-storage")).toHaveCount(0);
    expect("trust" in messages.Settings).toBe(false);
    expect("disclaimer" in messages.Shell).toBe(false);
    await expect(page.getByTestId("backup-not-encrypted")).toContainText(
      "Data in this browser is not encrypted, and the browser may clear it; the file you export is what keeps your ledger.",
    );
    await expect(page.getByTestId("settings-preferences")).toContainText(
      "Used by the price card and chart; the portfolio stays in the ledger's currency.",
    );
    await expect(page.getByTestId("settings-preferences")).toContainText(
      "English is the only language available.",
    );
    await expect(page.getByText("Choose how the interface looks.")).toHaveCount(
      0,
    );
  });

  test("keeps Advanced / technical details collapsed until opened", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/settings");

    const disclosure = page.getByTestId("settings-advanced-disclosure");

    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("settings-deployment")).toBeHidden();
    await expect(page.getByTestId("settings-deleted-entries")).toBeHidden();

    const box = await disclosure.boundingBox();

    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await disclosure.click();

    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("settings-deployment")).toBeVisible();
    await expect(page.getByTestId("settings-deleted-entries")).toBeVisible();
    await expect(page.getByTestId("settings-deployment")).toContainText(
      "/api on this origin",
    );
    await expect(
      page.getByTestId("settings-deleted-entries-empty"),
    ).toContainText("No deleted entries.");
  });

  test("exports an encrypted backup file", async ({ page }) => {
    await gotoSettled(page, "/settings");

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

    expect(download.suggestedFilename()).toMatch(
      /^satbasis-backup-\d{4}-\d{2}-\d{2}\.satbasis$/,
    );
    await expect(page.getByTestId("backup-export-dialog")).toHaveCount(0);
    await expect(page.getByTestId("backup-last")).toHaveText("Today");
  });

  test("restores a backup over a deleted database", async ({ page }) => {
    const passphrase = "correct horse battery staple";
    const consoleMessages: string[] = [];

    page.on("console", (message) => {
      consoleMessages.push(message.text());
    });

    await gotoSettled(page, "/settings");
    await chooseCurrency(page, "Euro (EUR)");

    await page.getByTestId("backup-export").click();
    await page.getByTestId("backup-passphrase").fill(passphrase);
    await page.getByTestId("backup-passphrase-confirm").fill(passphrase);

    const exportDownload = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const backup = await exportDownload;
    const backupPath = await backup.path();

    expect(backup.suggestedFilename()).toMatch(
      /^satbasis-backup-\d{4}-\d{2}-\d{2}\.satbasis$/,
    );
    expect(backupPath).not.toBeNull();

    await page.getByTestId("settings-delete-open").click();
    await page.getByTestId("settings-delete-confirm").click();
    await expect(page.getByTestId("backup-last")).toHaveText("Never");
    await expect(page.getByTestId("settings-currency")).toContainText(
      "US dollar (USD)",
    );

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    await reloadSettled(page);
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    await gotoSettled(page, "/settings");
    await page.getByTestId("backup-restore").click();
    await expect(page.getByTestId("backup-restore-dialog")).toContainText(
      "replaces everything saved in this browser",
    );
    await page.getByLabel("Backup file").setInputFiles(backupPath as string);
    await page.getByTestId("backup-restore-passphrase").fill(passphrase);
    await expect(page.getByTestId("backup-restore-dialog")).not.toContainText(
      passphrase,
    );

    const safetyDownload = page.waitForEvent("download");

    await page.getByTestId("backup-restore-submit").click();

    const safety = await safetyDownload;

    expect(safety.suggestedFilename()).toMatch(
      /^satbasis-backup-\d{4}-\d{2}-\d{2}\.satbasis$/,
    );
    await expect(page.getByTestId("backup-restore-dialog")).toHaveCount(0);
    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );
    await expect(page.getByTestId("backup-last")).toHaveText("Today");

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await expect(page.locator("body")).not.toContainText(passphrase);
    expect(
      consoleMessages.filter((message) => message.includes(passphrase)),
    ).toEqual([]);
  });

  test("restores a legacy .zksats backup file", async ({ page }) => {
    const passphrase = "correct horse battery staple";

    await gotoSettled(page, "/settings");
    await chooseCurrency(page, "Euro (EUR)");
    await page.getByTestId("backup-export").click();
    await page.getByTestId("backup-passphrase").fill(passphrase);
    await page.getByTestId("backup-passphrase-confirm").fill(passphrase);

    const exportDownload = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const backup = await exportDownload;
    const backupPath = await backup.path();

    expect(backupPath).not.toBeNull();
    const legacyBytes = await readFile(backupPath as string);

    await page.getByTestId("settings-delete-open").click();
    await page.getByTestId("settings-delete-confirm").click();
    await expect(page.getByTestId("backup-last")).toHaveText("Never");

    await page.getByTestId("backup-restore").click();
    await page.getByLabel("Backup file").setInputFiles({
      name: "zk-sats-backup-2023-11-14.zksats",
      mimeType: "application/octet-stream",
      buffer: legacyBytes,
    });
    await page.getByTestId("backup-restore-passphrase").fill(passphrase);

    const safetyDownload = page.waitForEvent("download");

    await page.getByTestId("backup-restore-submit").click();
    await safetyDownload;

    await expect(page.getByTestId("backup-restore-dialog")).toHaveCount(0);
    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );
    await expect(page.getByTestId("backup-last")).toHaveText("Today");

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });

  test("refuses a corrupt backup file and leaves the data alone", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await gotoSettled(page, "/settings");
    await page.getByTestId("backup-restore").click();
    await page.getByLabel("Backup file").setInputFiles({
      name: "broken.zksats",
      mimeType: "application/octet-stream",
      buffer: Buffer.from([0, 0, 0, 10, 1, 2]),
    });
    await page.getByTestId("backup-restore-passphrase").fill("any passphrase");

    let downloads = 0;

    page.on("download", () => {
      downloads += 1;
    });

    await page.getByTestId("backup-restore-submit").click();

    await expect(page.getByTestId("backup-restore-error")).toContainText(
      "not a valid satbasis backup",
    );
    await expect(page.getByTestId("backup-restore-dialog")).toBeVisible();
    expect(downloads).toBe(0);

    await page.getByTestId("backup-restore-cancel").click();
    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);
  });

  test("refuses the wrong passphrase and leaves the data alone", async ({
    page,
  }) => {
    const passphrase = "correct horse battery staple";

    await gotoSettled(page, "/settings");
    await page.getByTestId("backup-export").click();
    await page.getByTestId("backup-passphrase").fill(passphrase);
    await page.getByTestId("backup-passphrase-confirm").fill(passphrase);

    const exportDownload = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const backupPath = await (await exportDownload).path();

    await page.getByTestId("backup-restore").click();
    await page.getByLabel("Backup file").setInputFiles(backupPath as string);
    await page
      .getByTestId("backup-restore-passphrase")
      .fill("wrong passphrase");

    let downloads = 0;

    page.on("download", () => {
      downloads += 1;
    });

    await page.getByTestId("backup-restore-submit").click();

    await expect(page.getByTestId("backup-restore-error")).toContainText(
      "did not open the file",
    );
    await expect(page.getByTestId("backup-restore-dialog")).toBeVisible();
    expect(downloads).toBe(0);

    await page.getByTestId("backup-restore-cancel").click();
    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);
  });

  test("deletes all local data only after confirmation", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await gotoSettled(page, "/settings");
    await page.getByTestId("settings-theme").click();
    await page.getByRole("option", { name: "Dark" }).click();
    await expect(page.getByTestId("settings-theme")).toContainText("Dark");
    await chooseCurrency(page, "Euro (EUR)");
    await expect(page.getByTestId("settings-currency")).toContainText(
      "Euro (EUR)",
    );

    await page.getByTestId("settings-delete-open").click();

    await expect(page.getByTestId("settings-delete-dialog")).toBeVisible();
    await page.getByTestId("settings-delete-confirm").click();

    await expect(page.getByTestId("settings-delete-dialog")).toHaveCount(0);
    await expect(page.getByTestId("settings-theme")).toContainText("System");
    await expect(page.getByTestId("settings-currency")).toContainText(
      "US dollar (USD)",
    );

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-empty")).toBeVisible();

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    await page.getByRole("link", { name: "Home" }).click();
    await expect(page.getByTestId("portfolio-empty")).toBeVisible();
  });

  test("shows the pending state and refuses dismissal while deleting all local data", async ({
    page,
  }) => {
    await slowClear(page);

    await gotoSettled(page, "/settings");
    await page.getByTestId("settings-delete-open").click();

    const dialog = page.getByTestId("settings-delete-dialog");

    await expect(dialog).toBeVisible();

    await page.getByTestId("settings-delete-confirm").click();

    const confirm = page.getByTestId("settings-delete-confirm");

    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(confirm).toContainText("Deleting…");
    await expect(
      page.getByTestId("settings-delete-confirm-spinner"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Keep my data" }),
    ).toBeDisabled();

    await page.keyboard.press("Escape");

    await expect(dialog).toBeVisible();

    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId("settings-theme")).toContainText("System");
  });

  test("forgets the stored strike key without removing the source", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Strike stored",
      apiKey,
      optIn: true,
      newAccount: true,
    });
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await reloadSettled(page);
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await gotoSettled(page, "/settings");
    await expect(page.getByTestId("settings-strike-key")).toBeVisible();
    await page.getByTestId("settings-strike-key-forget").click();
    await page.getByTestId("settings-strike-key-confirm").click();

    await expect.poll(() => readStoredKey(page, sourceId)).toBeNull();
    await expect(page.getByTestId("settings-strike-key")).toHaveCount(0);

    await reloadSettled(page);
    expect(await readStoredKey(page, sourceId)).toBeNull();
    await expect(page.getByTestId("settings-strike-key")).toHaveCount(0);

    await gotoSettled(page, "/sources");
    await expect(page.getByText("Strike stored")).toBeVisible();
  });

  test("exports and restores the demo data only, leaving the real database unchanged", async ({
    page,
  }) => {
    const passphrase = "correct horse battery staple";

    await gotoSettled(page, "/");
    await seedRealSentinelRows(page);

    const realSourcesBefore = await readStoreRows<{ id: string }>(
      page,
      "sources",
      DATABASE_NAME,
    );
    const realEventsBefore = await readStoreRows<{ id: string }>(
      page,
      "events",
      DATABASE_NAME,
    );

    expect(realSourcesBefore.map((source) => source.id)).toEqual([
      REAL_ONLY_SOURCE_ID,
    ]);
    expect(realEventsBefore.map((event) => event.id)).toEqual([
      REAL_ONLY_EVENT_ID,
    ]);

    await gotoSettled(page, "/settings");
    await page.getByTestId("backup-export").click();
    await page.getByTestId("backup-passphrase").fill(passphrase);
    await page.getByTestId("backup-passphrase-confirm").fill(passphrase);

    const exportDownload = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const backup = await exportDownload;
    const backupPath = await backup.path();

    expect(backup.suggestedFilename()).toMatch(
      /^satbasis-backup-\d{4}-\d{2}-\d{2}\.satbasis$/,
    );
    expect(backupPath).not.toBeNull();
    expect(await readStoreRows(page, "sources", DATABASE_NAME)).toEqual(
      realSourcesBefore,
    );
    expect(await readStoreRows(page, "events", DATABASE_NAME)).toEqual(
      realEventsBefore,
    );

    await page.getByTestId("settings-delete-open").click();
    await page.getByTestId("settings-delete-confirm").click();

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    await gotoSettled(page, "/settings");
    await page.getByTestId("backup-restore").click();
    await page.getByLabel("Backup file").setInputFiles(backupPath as string);
    await page.getByTestId("backup-restore-passphrase").fill(passphrase);

    const safetyDownload = page.waitForEvent("download");

    await page.getByTestId("backup-restore-submit").click();
    await safetyDownload;

    await expect(page.getByTestId("backup-restore-dialog")).toHaveCount(0);

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    expect(await readStoreRows(page, "sources", DATABASE_NAME)).toEqual(
      realSourcesBefore,
    );
    expect(await readStoreRows(page, "events", DATABASE_NAME)).toEqual(
      realEventsBefore,
    );
  });

  test("clears the demo data only without reseeding it, leaving the real database unchanged", async ({
    page,
  }) => {
    await gotoSettled(page, "/");
    await seedRealSentinelRows(page);

    const realSourcesBefore = await readStoreRows<{ id: string }>(
      page,
      "sources",
      DATABASE_NAME,
    );
    const realEventsBefore = await readStoreRows<{ id: string }>(
      page,
      "events",
      DATABASE_NAME,
    );

    expect(realSourcesBefore.map((source) => source.id)).toEqual([
      REAL_ONLY_SOURCE_ID,
    ]);
    expect(realEventsBefore.map((event) => event.id)).toEqual([
      REAL_ONLY_EVENT_ID,
    ]);

    await gotoSettled(page, "/settings");
    await page.getByTestId("settings-delete-open").click();
    await page.getByTestId("settings-delete-confirm").click();

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByTestId("activity-empty")).toBeVisible();

    await page.getByRole("link", { name: "Sources" }).click();
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    const seededFlag = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      DEMO_SEEDED_KEY,
    );

    expect(seededFlag).not.toBeNull();

    await reloadSettled(page);
    await expect(page.getByTestId("sources-empty")).toBeVisible();

    expect(await readStoreRows(page, "sources", DATABASE_NAME)).toEqual(
      realSourcesBefore,
    );
    expect(await readStoreRows(page, "events", DATABASE_NAME)).toEqual(
      realEventsBefore,
    );
  });

  test("lists a deleted entry with its provenance and removes it on undo", async ({
    page,
  }) => {
    const occurredAt = Date.UTC(2024, 7, 1);

    await seedLedgerRows(page, {
      sources: [
        {
          id: "src_sole",
          createdAt: occurredAt,
          updatedAt: occurredAt,
          kind: "strike",
          label: "Solo Strike",
          status: "active",
          lastSyncedAt: null,
          lastError: null,
        },
      ],
      events: [
        {
          id: "evt_sole",
          type: "acquisition",
          occurredAt,
          updatedAt: occurredAt,
          settlementCurrency: "EUR",
          sats: 123_456,
          feeSats: null,
          description: "Only row",
          note: null,
          sourceId: "src_sole",
          sourceLabel: "Solo Strike",
          counterparty: null,
          externalId: null,
          txid: null,
          amountMinor: 6_500,
          basisProvenance: "recorded",
          classification: null,
        },
      ],
    });

    const settingsPage = await page.context().newPage();

    try {
      await skipDemoSeed(settingsPage);
      await gotoSettled(page, "/activity");
      await page
        .getByTestId("activity-row")
        .filter({ hasText: "Only row" })
        .getByTestId("activity-row-open")
        .click();
      await page.getByTestId("activity-delete-open").click();
      await page.getByTestId("activity-delete-confirm").click();
      await expect(page.getByTestId("activity-row")).toHaveCount(0);

      await gotoSettled(settingsPage, "/settings");
      await reloadSettled(settingsPage);
      await openAdvanced(settingsPage);

      const card = settingsPage.getByTestId("settings-deleted-entries");
      const row = card.getByTestId("deleted-entry-row");

      await expect(row).toHaveCount(1);
      await expect(row.getByTestId("deleted-entry-type")).toHaveText(
        "Acquisition",
      );
      await expect(row.getByTestId("deleted-entry-sats")).toHaveText(
        "123,456 sats",
      );
      await expect(row.getByTestId("deleted-entry-source")).toHaveText(
        "Solo Strike",
      );
      await expect(row.getByTestId("deleted-entry-description")).toHaveText(
        "Only row",
      );
      await expect(row.getByTestId("deleted-entry-occurred-at")).toHaveText(
        new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
          occurredAt,
        ),
      );
      await expect(card.locator("button, input, select, textarea")).toHaveCount(
        0,
      );

      await page.getByTestId("activity-undo").click();
      await expect(page.getByTestId("activity-row")).toHaveCount(1);

      await reloadSettled(settingsPage);
      await openAdvanced(settingsPage);
      await expect(
        settingsPage.getByTestId("settings-deleted-entries-empty"),
      ).toBeVisible();
      await expect(settingsPage.getByTestId("deleted-entry-row")).toHaveCount(
        0,
      );
    } finally {
      await settingsPage.close();
    }
  });

  test("renders a legacy tombstone with fallbacks and restores the file's tombstones after delete-all", async ({
    page,
  }) => {
    const passphrase = "correct horse battery staple";
    const legacyTombstone = {
      id: "evt_legacy_gone",
      deletedAt: Date.UTC(2024, 8, 1),
    };

    await seedLedgerRows(page, { deletedEvents: [legacyTombstone] });
    await gotoSettled(page, "/settings");
    await openAdvanced(page);

    const card = page.getByTestId("settings-deleted-entries");
    const row = card.getByTestId("deleted-entry-row");

    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("deleted-entry-deleted-at")).toHaveText(
      new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
        legacyTombstone.deletedAt,
      ),
    );
    await expect(row.getByTestId("deleted-entry-occurred-at")).toHaveText(
      "Not recorded",
    );
    await expect(row.getByTestId("deleted-entry-type")).toHaveText(
      "Not recorded",
    );
    await expect(row.getByTestId("deleted-entry-sats")).toHaveText(
      "Not recorded",
    );
    await expect(row.getByTestId("deleted-entry-source")).toHaveText(
      "Not provided",
    );
    await expect(row.getByTestId("deleted-entry-description")).toHaveText(
      "Not provided",
    );
    await expect(card.locator("button, input, select, textarea")).toHaveCount(
      0,
    );

    await page.getByTestId("backup-export").click();
    await page.getByTestId("backup-passphrase").fill(passphrase);
    await page.getByTestId("backup-passphrase-confirm").fill(passphrase);
    const exportDownload = page.waitForEvent("download");

    await page.getByTestId("backup-export-submit").click();

    const backupPath = await (await exportDownload).path();

    expect(backupPath).not.toBeNull();

    await page.getByTestId("settings-delete-open").click();
    await page.getByTestId("settings-delete-confirm").click();
    await expect(
      page.getByTestId("settings-deleted-entries-empty"),
    ).toBeVisible();
    await expect(page.getByTestId("deleted-entry-row")).toHaveCount(0);

    await page.getByTestId("backup-restore").click();
    await page.getByLabel("Backup file").setInputFiles(backupPath as string);
    await page.getByTestId("backup-restore-passphrase").fill(passphrase);
    const safetyDownload = page.waitForEvent("download");

    await page.getByTestId("backup-restore-submit").click();
    await safetyDownload;

    await expect(page.getByTestId("backup-restore-dialog")).toHaveCount(0);
    await expect(page.getByTestId("deleted-entry-row")).toHaveCount(1);
    await expect(page.getByTestId("deleted-entry-row")).toContainText(
      "Not recorded",
    );
    await expect(page.getByTestId("deleted-entry-row")).toContainText(
      "Not provided",
    );
  });

  test("does not scroll the page sideways across the viewport ladder", async ({
    page,
  }) => {
    await gotoSettled(page, "/settings");
    await openAdvanced(page);

    for (const viewport of SETTINGS_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expect(page.getByTestId("settings-preferences")).toBeVisible();

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );

      expect(overflow).toBeLessThanOrEqual(0);
    }
  });

  test("keeps the backup dialog inside the viewport at the narrow and short edges", async ({
    page,
  }) => {
    for (const viewport of [
      { width: 375, height: 667 },
      { width: 1280, height: 720 },
    ]) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/settings");
      await page.getByTestId("backup-export").click();

      const dialog = page.getByTestId("backup-export-dialog");

      await expect(dialog).toBeVisible();

      const box = await dialog.boundingBox();

      expect(box).not.toBeNull();
      if (box === null) {
        continue;
      }
      expect(box.x).toBeGreaterThanOrEqual(16 - 1);
      expect(box.y).toBeGreaterThanOrEqual(16 - 1);
      expect(box.width).toBeLessThanOrEqual(viewport.width - 32 + 1);
      expect(box.height).toBeLessThanOrEqual(viewport.height - 32 + 1);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 16 + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 16 + 1);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });
});
