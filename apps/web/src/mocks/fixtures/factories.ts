import type {
  LedgerEvent,
  PortfolioBucketKind,
  PortfolioSnapshot,
  PortfolioSourceBreakdown,
  PortfolioValuePoint,
  PortfolioWarning,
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
  sourceLabel: null,
  counterparty: "Strike",
  externalId: null,
  pairedEventId: null,
  classification: null,
  basisProvenance: "recorded",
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

const SATS_PER_BTC = 100_000_000;
const MINOR_UNITS_PER_MAJOR = 100;
const PORTFOLIO_FIXTURE_DAY_MS = 86_400_000;
const PORTFOLIO_FIXTURE_START = Date.UTC(2023, 0, 1);
const PORTFOLIO_FIXTURE_DAY_COUNT = 400;
const PORTFOLIO_FIXTURE_BASE_PRICE = 27_000;
const PORTFOLIO_FIXTURE_DAILY_DRIFT = 90;
const PORTFOLIO_FIXTURE_BACKUP_AGE_DAYS = 12;

type PortfolioFixtureAcquisition = {
  at: number;
  sats: number;
  costMinor: number;
  sourceId: string | null;
  label: string | null;
  kind: PortfolioBucketKind;
};

const PORTFOLIO_FIXTURE_ACQUISITIONS: readonly PortfolioFixtureAcquisition[] = [
  {
    at: 40,
    sats: 1_500_000,
    costMinor: 70_000,
    sourceId: "src_strike",
    label: "Strike",
    kind: "strike-api",
  },
  {
    at: 150,
    sats: 800_000,
    costMinor: 42_000,
    sourceId: "src_cold",
    label: "Cold storage",
    kind: "wallet",
  },
  {
    at: 260,
    sats: 600_000,
    costMinor: 33_000,
    sourceId: "src_cold",
    label: "Cold storage",
    kind: "wallet",
  },
  {
    at: 340,
    sats: 500_000,
    costMinor: 27_000,
    sourceId: "src_strike",
    label: "Strike",
    kind: "strike-api",
  },
  {
    at: 395,
    sats: 320_000,
    costMinor: 0,
    sourceId: null,
    label: null,
    kind: "unknown",
  },
];

const toValueMinor = (sats: number, price: number): number =>
  Math.round((sats / SATS_PER_BTC) * price * MINOR_UNITS_PER_MAJOR);

export const makePortfolioValuePoint = (
  timestamp: number,
  valueMinor: number,
): PortfolioValuePoint => ({ timestamp, valueMinor });

const makeBreakdown = (lastPrice: number): PortfolioSourceBreakdown[] => {
  const buckets = new Map<string, PortfolioSourceBreakdown>();

  for (const acquisition of PORTFOLIO_FIXTURE_ACQUISITIONS) {
    const key = `${acquisition.kind}:${acquisition.sourceId ?? "unknown"}`;
    const bucket = buckets.get(key) ?? {
      sourceId: acquisition.sourceId,
      label: acquisition.label,
      kind: acquisition.kind,
      sats: 0,
      valueMinor: 0,
    };

    bucket.sats += acquisition.sats;
    buckets.set(key, bucket);
  }

  return [...buckets.values()].map((bucket) => ({
    ...bucket,
    valueMinor: toValueMinor(bucket.sats, lastPrice),
  }));
};

const makeWarnings = (): PortfolioWarning[] => [
  {
    id: "unknown-basis",
    kind: "unknownBasis",
    sourceId: null,
    label: null,
    count: 1,
  },
  {
    id: "backup-age",
    kind: "backupAge",
    sourceId: null,
    label: null,
    count: PORTFOLIO_FIXTURE_BACKUP_AGE_DAYS,
  },
  {
    id: "sync-error",
    kind: "syncError",
    sourceId: "src_strike",
    label: "Strike",
    count: null,
  },
];

export const makePortfolioSnapshot = (
  overrides: Partial<PortfolioSnapshot> = {},
): PortfolioSnapshot => {
  const points = Array.from(
    { length: PORTFOLIO_FIXTURE_DAY_COUNT },
    (_, index) => {
      const price =
        PORTFOLIO_FIXTURE_BASE_PRICE + index * PORTFOLIO_FIXTURE_DAILY_DRIFT;
      const sats = PORTFOLIO_FIXTURE_ACQUISITIONS.filter(
        (acquisition) => acquisition.at <= index,
      ).reduce((total, acquisition) => total + acquisition.sats, 0);

      return makePortfolioValuePoint(
        PORTFOLIO_FIXTURE_START + index * PORTFOLIO_FIXTURE_DAY_MS,
        toValueMinor(sats, price),
      );
    },
  );

  const lastPrice =
    PORTFOLIO_FIXTURE_BASE_PRICE +
    (PORTFOLIO_FIXTURE_DAY_COUNT - 1) * PORTFOLIO_FIXTURE_DAILY_DRIFT;

  return {
    currency: overrides.currency ?? "USD",
    sats: PORTFOLIO_FIXTURE_ACQUISITIONS.reduce(
      (total, acquisition) => total + acquisition.sats,
      0,
    ),
    costBasisMinor: PORTFOLIO_FIXTURE_ACQUISITIONS.reduce(
      (total, acquisition) => total + acquisition.costMinor,
      0,
    ),
    points,
    breakdown: makeBreakdown(lastPrice),
    warnings: makeWarnings(),
    ...overrides,
  };
};
