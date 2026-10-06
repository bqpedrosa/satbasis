import type { LedgerEvent } from "../contract";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const DEMO_NOW = Date.UTC(2024, 8, 29, 10, 15);
const STRIKE_SOURCE_ID = "src_strike";
const COLD_SOURCE_ID = "src_cold";
const PURCHASE_COUNT = 24;

type LedgerEventSeed = Omit<
  LedgerEvent,
  "createdAt" | "updatedAt" | "sourceLabel" | "txid"
>;

const SOURCE_LABELS: Record<string, string> = {
  [STRIKE_SOURCE_ID]: "Strike",
  [COLD_SOURCE_ID]: "Cold storage",
};

const seed = (event: LedgerEventSeed): LedgerEvent => ({
  ...event,
  txid: null,
  sourceLabel:
    event.sourceId === null ? null : (SOURCE_LABELS[event.sourceId] ?? null),
  createdAt: event.occurredAt,
  updatedAt: event.occurredAt,
});

const PURCHASES: LedgerEvent[] = Array.from(
  { length: PURCHASE_COUNT },
  (_, index) =>
    seed({
      id: `evt_buy_${index + 1}`,
      type: "acquisition",
      occurredAt: DEMO_NOW - index * DAY_MS,
      settlementCurrency: "EUR",
      amountMinor: 6_500,
      sats: 79_000 + index * 421,
      feeSats: null,
      description: "Via an on-chain transaction",
      note: null,
      sourceId: STRIKE_SOURCE_ID,
      counterparty: "Strike",
      externalId: `strike_order_${index + 1}`,
      pairedEventId: null,
      classification: null,
      basisProvenance: "recorded",
    }),
);

const PAIRED_TRANSFER = [
  seed({
    id: "evt_transfer_out_paired",
    type: "selfTransferOut",
    occurredAt: DEMO_NOW - 2 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 500_000,
    feeSats: null,
    description: "Via an on-chain transaction",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    counterparty: null,
    externalId: "strike_withdrawal_paired",
    pairedEventId: "evt_transfer_in_paired",
    classification: null,
    basisProvenance: "paired",
  }),
  seed({
    id: "evt_transfer_in_paired",
    type: "selfTransferIn",
    occurredAt: DEMO_NOW - 2 * DAY_MS + HOUR_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 500_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: COLD_SOURCE_ID,
    counterparty: null,
    externalId: null,
    pairedEventId: "evt_transfer_out_paired",
    classification: null,
    basisProvenance: "paired",
  }),
];

const UNPAIRED_TRANSFER = [
  seed({
    id: "evt_transfer_out_unpaired",
    type: "selfTransferOut",
    occurredAt: DEMO_NOW - 6 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 250_000,
    feeSats: null,
    description: "Via an on-chain transaction",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    counterparty: null,
    externalId: "strike_withdrawal_unpaired",
    pairedEventId: null,
    classification: null,
    basisProvenance: "unknown",
  }),
  seed({
    id: "evt_transfer_in_unpaired",
    type: "selfTransferIn",
    occurredAt: DEMO_NOW - 5 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 250_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: COLD_SOURCE_ID,
    counterparty: null,
    externalId: null,
    pairedEventId: null,
    classification: null,
    basisProvenance: "unknown",
  }),
];

const REMAINDER = [
  seed({
    id: "evt_receipt_unknown",
    type: "unknownBasisAcquisition",
    occurredAt: DEMO_NOW - 4 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 50_000,
    feeSats: null,
    description: "Received on-chain",
    note: null,
    sourceId: COLD_SOURCE_ID,
    counterparty: null,
    externalId: "onchain_receipt_unknown",
    pairedEventId: null,
    classification: null,
    basisProvenance: "unknown",
  }),
  seed({
    id: "evt_sale_1",
    type: "disposal",
    occurredAt: DEMO_NOW - 8 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 6_200,
    sats: 100_000,
    feeSats: null,
    description: "Sold bitcoin",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    counterparty: "Strike",
    externalId: "strike_sale_1",
    pairedEventId: null,
    classification: null,
    basisProvenance: "recorded",
  }),
  seed({
    id: "evt_withdrawal_1",
    type: "withdrawal",
    occurredAt: DEMO_NOW - 9 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 300_000,
    feeSats: null,
    description: "Withdrawn to an external wallet",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    counterparty: null,
    externalId: "strike_withdrawal_1",
    pairedEventId: null,
    classification: null,
    basisProvenance: "unknown",
  }),
  seed({
    id: "evt_fee_1",
    type: "fee",
    occurredAt: DEMO_NOW - 10 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 1_200,
    feeSats: 1_200,
    description: "Network fee",
    note: null,
    sourceId: COLD_SOURCE_ID,
    counterparty: null,
    externalId: null,
    pairedEventId: null,
    classification: null,
    basisProvenance: "recorded",
  }),
];

export const makeDemoLedgerEvents = (): LedgerEvent[] =>
  [...PURCHASES, ...PAIRED_TRANSFER, ...UNPAIRED_TRANSFER, ...REMAINDER].sort(
    (left, right) =>
      right.occurredAt - left.occurredAt || left.id.localeCompare(right.id),
  );
