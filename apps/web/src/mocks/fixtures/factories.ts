import type {
  LedgerEvent,
  PricePoint,
  PriceSeries,
  Source,
  Wallet,
} from "@zk-sats/core";

const FIXTURE_EPOCH = Date.UTC(2024, 0, 1);

let sequence = 0;

const nextId = (prefix: string): string => {
  sequence += 1;
  return `${prefix}_${sequence}`;
};

export const makeSource = (overrides: Partial<Source> = {}): Source => ({
  id: nextId("src"),
  createdAt: FIXTURE_EPOCH,
  updatedAt: FIXTURE_EPOCH,
  kind: "strike-api",
  label: "Strike",
  status: "active",
  lastSyncedAt: FIXTURE_EPOCH,
  lastError: null,
  ...overrides,
});

export const makeWallet = (overrides: Partial<Wallet> = {}): Wallet => ({
  ...makeSource({ kind: "wallet", label: "Ledger" }),
  kind: "wallet",
  descriptor:
    "zpub6rFixtureDescriptor0000000000000000000000000000000000000000000000",
  scriptType: "p2wpkh",
  chains: {
    external: { gapLimit: 20, scannedAddresses: 20, scanComplete: true },
    internal: { gapLimit: 20, scannedAddresses: 20, scanComplete: true },
  },
  ...overrides,
});

export const makeLedgerEvent = (
  overrides: Partial<LedgerEvent> = {},
): LedgerEvent => ({
  id: nextId("evt"),
  createdAt: FIXTURE_EPOCH,
  updatedAt: FIXTURE_EPOCH,
  type: "acquisition",
  occurredAt: FIXTURE_EPOCH,
  settlementCurrency: "EUR",
  amountMinor: 100_000,
  sats: 2_500_000,
  feeSats: null,
  description: "Via an on-chain transaction",
  note: null,
  sourceId: "src_1",
  counterparty: "Strike",
  externalId: null,
  pairedEventId: null,
  ...overrides,
});

const PRICE_FIXTURE_START = Date.UTC(2024, 0, 1);
const PRICE_FIXTURE_DAY_MS = 86_400_000;
const PRICE_FIXTURE_DAILY_DRIFT_USD = 25;
const PRICE_FIXTURE_EUR_RATIO = 0.9;
const PRICE_FIXTURE_POINT_COUNT = 60;
const PRICE_FIXTURE_HEAD_USD = 61_500;
const PRICE_FIXTURE_BASE_USD =
  PRICE_FIXTURE_HEAD_USD -
  (PRICE_FIXTURE_POINT_COUNT - 1) * PRICE_FIXTURE_DAILY_DRIFT_USD;

export const makePricePoint = (
  timestamp: number,
  price: number,
): PricePoint => ({ timestamp, price });

export const makePriceSeries = (
  overrides: Partial<PriceSeries> = {},
): PriceSeries => {
  const currency = overrides.currency ?? "USD";

  return {
    currency,
    points: Array.from({ length: PRICE_FIXTURE_POINT_COUNT }, (_, index) => {
      const usd =
        PRICE_FIXTURE_BASE_USD + index * PRICE_FIXTURE_DAILY_DRIFT_USD;
      const price =
        currency === "EUR" ? Math.round(usd * PRICE_FIXTURE_EUR_RATIO) : usd;

      return makePricePoint(
        PRICE_FIXTURE_START + index * PRICE_FIXTURE_DAY_MS,
        price,
      );
    }),
    ...overrides,
  };
};
