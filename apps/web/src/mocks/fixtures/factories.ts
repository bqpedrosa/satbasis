import type {
  LedgerEvent,
  PricePoint,
  PriceSeries,
  Source,
  Wallet,
} from "@/lib";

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

export const makePricePoint = (
  timestamp: number,
  prices: Record<string, number>,
): PricePoint => ({ timestamp, prices });

export const makePriceSeries = (
  overrides: Partial<PriceSeries> = {},
): PriceSeries => ({
  currency: "USD",
  points: [
    makePricePoint(Date.UTC(2024, 0, 1), { USD: 42_000, EUR: 38_500 }),
    makePricePoint(Date.UTC(2024, 0, 2), { USD: 43_100, EUR: 39_400 }),
    makePricePoint(Date.UTC(2024, 0, 3), { USD: 41_800, EUR: 38_100 }),
  ],
  ...overrides,
});
