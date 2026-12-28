import { expect, test } from "@playwright/test";
import type {
  Address,
  ChainStateUtxo,
  LedgerEvent,
  Source,
} from "@satbasis/core";
import {
  type StoredPriceRow,
  seedLedgerRows,
  seedPreferences,
} from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const VALUE_SATS = 120_000;
const TXID = "a1".repeat(32);
const DECIDED_TXID = "b2".repeat(32);
const WALLET_ID = "src_watch";
const WALLET_LABEL = "Watch-only wallet";

const SYNCED_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

const wallet: Source = {
  id: WALLET_ID,
  kind: "wallet",
  label: WALLET_LABEL,
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const address: Address = {
  id: `${WALLET_ID}:0:0`,
  walletId: WALLET_ID,
  chain: 0,
  index: 0,
  address: "bc1qwalletunlinked0exampleaddressxxxxxxxxxxxxxxxxx",
  derivationPath: "m/84'/0'/0'/0/0",
  used: true,
};

const output: ChainStateUtxo = {
  id: `${WALLET_ID}:${TXID}:0`,
  walletId: WALLET_ID,
  addressId: address.id,
  txid: TXID,
  vout: 0,
  valueSats: VALUE_SATS,
  blockHeight: 800_000,
  blockTime: JANUARY_10,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
};

const receipt: LedgerEvent = {
  id: "evt_watch_receipt",
  type: "unknownBasisAcquisition",
  occurredAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
  settlementCurrency: "USD",
  sats: VALUE_SATS,
  feeSats: null,
  description: null,
  note: null,
  sourceId: WALLET_ID,
  sourceLabel: WALLET_LABEL,
  counterparty: null,
  externalId: `${DECIDED_TXID}:0`,
  txid: DECIDED_TXID,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
};

const decidedOutput: ChainStateUtxo = {
  id: `${WALLET_ID}:${DECIDED_TXID}:0`,
  walletId: WALLET_ID,
  addressId: address.id,
  txid: DECIDED_TXID,
  vout: 0,
  valueSats: VALUE_SATS,
  blockHeight: 800_000,
  blockTime: JANUARY_10,
  linkedEventId: receipt.id,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
};

const PRICES: StoredPriceRow[] = [
  {
    currency: "USD",
    points: [{ timestamp: JANUARY_10, price: 60_000 }],
    fetchedAt: FEBRUARY_20,
    spotTimestamp: JANUARY_10,
  },
];

const warningName = (lastSyncedAt: number): string =>
  `${WALLET_LABEL}: 1 output worth 120,000 sats has no ledger entry, last scanned ${new Intl.DateTimeFormat("en", SYNCED_FORMAT).format(lastSyncedAt)}`;

test.describe("wallet unlinked outputs", () => {
  test("states a wallet's undecided outputs on Home and in its wallet panel, and keeps both across a reload", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedgerRows(page, {
      sources: [wallet],
      events: [receipt],
      prices: PRICES,
      addresses: [address],
      utxos: [output, decidedOutput],
    });

    const homeWarning = page.getByRole("link", {
      name: warningName(FEBRUARY_20),
    });

    await expect(homeWarning).toBeVisible();
    await expect(homeWarning).toHaveAttribute("href", "/sources");

    await gotoSettled(page, "/sources");

    const row = page
      .getByTestId("source-row")
      .filter({ hasText: WALLET_LABEL });

    await expect(row).toHaveCount(1);
    await row
      .getByRole("button", { name: `Open details for ${WALLET_LABEL}` })
      .click();
    await expect(page.getByTestId("wallet-panel-undecided")).toHaveText(
      "1 undecided output · 120,000 sats",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await reloadSettled(page);

    await row
      .getByRole("button", { name: `Open details for ${WALLET_LABEL}` })
      .click();
    await expect(page.getByTestId("wallet-panel-undecided")).toHaveText(
      "1 undecided output · 120,000 sats",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await gotoSettled(page, "/");

    await expect(
      page.getByRole("link", { name: warningName(FEBRUARY_20) }),
    ).toBeVisible();
  });
});
