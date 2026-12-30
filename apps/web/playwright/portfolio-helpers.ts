import type { Page } from "@playwright/test";
import type {
  AcquisitionEvent,
  LedgerEvent,
  ReconciliationRecord,
  SelfTransferOutEvent,
  Source,
  StatementRecord,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import { type StoredPriceRow, seedLedgerRows } from "./ledger-helpers";

export const DAY_MS = 86_400_000;

export const DECEMBER_1 = Date.UTC(2023, 11, 1);

export const JANUARY_10 = Date.UTC(2024, 0, 10);

export const JANUARY_20 = Date.UTC(2024, 0, 20);

export const FEBRUARY_20 = Date.UTC(2024, 1, 20);

export const FEBRUARY_29 = Date.UTC(2024, 1, 29);

export const HOUR_MS = 3_600_000;

export const acquisition = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
  currency = "USD",
  sourceId: string | null = null,
  sourceLabel: string | null = null,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: currency,
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

export const unknownBasis = (
  id: string,
  occurredAt: number,
  sats: number,
  sourceId: string | null = null,
  sourceLabel: string | null = null,
): UnknownBasisAcquisitionEvent => ({
  id,
  type: "unknownBasisAcquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

export const pendingOutflow = (
  id: string,
  occurredAt: number,
  sats: number,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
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
  pairingStatus: "pending",
  pairedEventId: null,
});

export const summaryOverflows = (page: Page) =>
  page.evaluate(() => {
    const testIds = [
      "portfolio-gain",
      "portfolio-realised",
      "portfolio-change",
    ];

    return testIds.flatMap((testId) => {
      const row =
        document.querySelector(`[data-testid='${testId}']`) ??
        (testId === "portfolio-realised"
          ? document.querySelector("[data-testid='portfolio-realised-absent']")
          : null);
      const card = row?.parentElement ?? null;

      if (row === null || card === null) {
        return [`${testId}: missing`];
      }

      const cardBox = card.getBoundingClientRect();

      return Array.from(row.querySelectorAll("span")).flatMap((figure) => {
        const box = figure.getBoundingClientRect();
        const inside =
          box.left >= cardBox.left &&
          box.right <= cardBox.right &&
          box.top >= cardBox.top &&
          box.bottom <= cardBox.bottom;

        return inside
          ? []
          : [`${testId}: ${figure.textContent ?? ""} crosses its card box`];
      });
    });
  });

export const STRIKE_ACCOUNT: Source = {
  id: "src_kept",
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

export const COLD_STORAGE: Source = {
  id: "src_cold",
  kind: "wallet",
  label: "Cold storage",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

export const seedLedger = (
  page: Page,
  events: readonly LedgerEvent[],
  {
    sources = [],
    prices = [],
    statements = [],
    reconciliations = [],
    reloadPath = "/",
  }: {
    sources?: readonly Source[];
    prices?: readonly StoredPriceRow[];
    statements?: readonly StatementRecord[];
    reconciliations?: readonly ReconciliationRecord[];
    reloadPath?: string;
  } = {},
) =>
  seedLedgerRows(page, {
    sources,
    events,
    prices,
    statements,
    reconciliations,
    reloadPath,
  });

export const trackPortfolio = (page: Page) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const portfolioRequests: string[] = [];
  const priceRequests: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/portfolio")) {
      portfolioRequests.push(request.url());
    }

    if (request.url().includes("/api/v1/price/series")) {
      priceRequests.push(request.url());
    }
  });

  return { pageErrors, consoleErrors, portfolioRequests, priceRequests };
};
