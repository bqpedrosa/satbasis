import type { PriceSeriesResponse } from "@satbasis/api";
import type {
  AcquisitionEvent,
  Currency,
  FxSeries,
  PricePoint,
} from "@satbasis/core";

const FIXTURE_EPOCH = Date.UTC(2024, 0, 1);

let sequence = 0;

const nextId = (prefix: string): string => {
  sequence += 1;
  return `${prefix}_${sequence}`;
};

export const makeLedgerEvent = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  id: nextId("evt"),
  type: "acquisition",
  occurredAt: FIXTURE_EPOCH,
  updatedAt: FIXTURE_EPOCH,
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
  txid: null,
  basisProvenance: "recorded",
  classification: null,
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

const toFixturePrice = (usd: number, currency: Currency): number =>
  currency === "EUR" ? Math.round(usd * PRICE_FIXTURE_EUR_RATIO) : usd;

export const MOCK_FX_SERIES: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: Date.UTC(2024, 0, 1), rate: 1.1 },
    { timestamp: Date.UTC(2024, 0, 10), rate: 1.1 },
    { timestamp: Date.UTC(2024, 1, 20), rate: 1.1 },
    { timestamp: Date.UTC(2024, 1, 29), rate: 1.2 },
  ],
};

export const makePricePoint = (
  timestamp: number,
  price: number,
): PricePoint => ({ timestamp, price });

export const makePriceSeries = (
  overrides: Partial<PriceSeriesResponse> = {},
): PriceSeriesResponse => {
  const currency = overrides.currency ?? "USD";
  const closes = Array.from(
    { length: PRICE_FIXTURE_POINT_COUNT - 1 },
    (_, index) =>
      makePricePoint(
        PRICE_FIXTURE_START + index * PRICE_FIXTURE_DAY_MS,
        toFixturePrice(
          PRICE_FIXTURE_BASE_USD + index * PRICE_FIXTURE_DAILY_DRIFT_USD,
          currency,
        ),
      ),
  );
  const defaultPoints = [
    ...closes,
    makePricePoint(
      PRICE_FIXTURE_START +
        (PRICE_FIXTURE_POINT_COUNT - 1) * PRICE_FIXTURE_DAY_MS,
      toFixturePrice(PRICE_FIXTURE_HEAD_USD, currency),
    ),
  ];
  const points = overrides.points ?? defaultPoints;

  return {
    currency,
    points,
    spotTimestamp:
      overrides.spotTimestamp !== undefined
        ? overrides.spotTimestamp
        : (points.at(-1)?.timestamp ?? null),
  };
};
