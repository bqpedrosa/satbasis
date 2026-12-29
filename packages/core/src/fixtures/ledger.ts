import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const DEMO_NOW = Date.UTC(2024, 1, 29, 10, 15);
const STRIKE_SOURCE_ID = "src_strike";
const COLD_SOURCE_ID = "src_cold";
const PURCHASE_COUNT = 24;

const SOURCE_LABELS: Record<string, string> = {
  [STRIKE_SOURCE_ID]: "Strike",
  [COLD_SOURCE_ID]: "Cold storage",
};

const sourceLabel = (sourceId: string | null): string | null =>
  sourceId === null ? null : (SOURCE_LABELS[sourceId] ?? null);

const PURCHASES: AcquisitionEvent[] = Array.from(
  { length: PURCHASE_COUNT },
  (_, index) => ({
    id: `evt_buy_${index + 1}`,
    type: "acquisition",
    occurredAt: DEMO_NOW - (index + 1) * DAY_MS,
    updatedAt: DEMO_NOW - (index + 1) * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 6_500,
    sats: 116_300 + index * 48,
    feeSats: null,
    description: "Via an on-chain transaction",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    sourceLabel: sourceLabel(STRIKE_SOURCE_ID),
    counterparty: "Strike",
    externalId: `strike_order_${index + 1}`,
    txid: null,
    basisProvenance: "recorded",
    classification: null,
  }),
);

const PAIRED_TRANSFER: LedgerEvent[] = [
  {
    id: "evt_transfer_out_paired",
    type: "selfTransferOut",
    occurredAt: DEMO_NOW - 2 * DAY_MS,
    updatedAt: DEMO_NOW - 2 * DAY_MS,
    settlementCurrency: "EUR",
    sats: 500_000,
    feeSats: null,
    description: "Via an on-chain transaction",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    sourceLabel: sourceLabel(STRIKE_SOURCE_ID),
    counterparty: null,
    externalId: "strike_withdrawal_paired",
    txid: null,
    pairingStatus: "paired",
    pairedEventId: "evt_transfer_in_paired",
  } satisfies SelfTransferOutEvent,
  {
    id: "evt_transfer_in_paired",
    type: "selfTransferIn",
    occurredAt: DEMO_NOW - 2 * DAY_MS + HOUR_MS,
    updatedAt: DEMO_NOW - 2 * DAY_MS + HOUR_MS,
    settlementCurrency: "EUR",
    sats: 500_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: COLD_SOURCE_ID,
    sourceLabel: sourceLabel(COLD_SOURCE_ID),
    counterparty: null,
    externalId: null,
    txid: null,
    pairingStatus: "paired",
    pairedEventId: "evt_transfer_out_paired",
  } satisfies SelfTransferInEvent,
];

const UNPAIRED_TRANSFER: LedgerEvent[] = [
  {
    id: "evt_transfer_out_unpaired",
    type: "selfTransferOut",
    occurredAt: DEMO_NOW - 6 * DAY_MS,
    updatedAt: DEMO_NOW - 6 * DAY_MS,
    settlementCurrency: "EUR",
    sats: 250_000,
    feeSats: null,
    description: "Via an on-chain transaction",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    sourceLabel: sourceLabel(STRIKE_SOURCE_ID),
    counterparty: null,
    externalId: "strike_withdrawal_unpaired",
    txid: null,
    pairingStatus: "unpaired",
    pairedEventId: null,
  } satisfies SelfTransferOutEvent,
  {
    id: "evt_transfer_in_unpaired",
    type: "selfTransferIn",
    occurredAt: DEMO_NOW - 5 * DAY_MS,
    updatedAt: DEMO_NOW - 5 * DAY_MS,
    settlementCurrency: "EUR",
    sats: 250_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: COLD_SOURCE_ID,
    sourceLabel: sourceLabel(COLD_SOURCE_ID),
    counterparty: null,
    externalId: null,
    txid: null,
    pairingStatus: "unpaired",
    pairedEventId: null,
  } satisfies SelfTransferInEvent,
];

const REMAINDER: LedgerEvent[] = [
  {
    id: "evt_receipt_unknown",
    type: "unknownBasisAcquisition",
    occurredAt: DEMO_NOW - 4 * DAY_MS,
    updatedAt: DEMO_NOW - 4 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 0,
    sats: 50_000,
    feeSats: null,
    description: "Received on-chain",
    note: null,
    sourceId: COLD_SOURCE_ID,
    sourceLabel: sourceLabel(COLD_SOURCE_ID),
    counterparty: null,
    externalId: "onchain_receipt_unknown",
    txid: null,
    basisProvenance: "unknown",
    classification: null,
  } satisfies UnknownBasisAcquisitionEvent,
  {
    id: "evt_sale_1",
    type: "disposal",
    occurredAt: DEMO_NOW - 8 * DAY_MS,
    updatedAt: DEMO_NOW - 8 * DAY_MS,
    settlementCurrency: "EUR",
    amountMinor: 5_500,
    sats: 100_000,
    feeSats: null,
    description: "Sold bitcoin",
    note: null,
    sourceId: STRIKE_SOURCE_ID,
    sourceLabel: sourceLabel(STRIKE_SOURCE_ID),
    counterparty: "Strike",
    externalId: "strike_sale_1",
    txid: null,
    basisProvenance: "recorded",
  } satisfies DisposalEvent,
];

export const makeDemoLedgerEvents = (): LedgerEvent[] =>
  [...PURCHASES, ...PAIRED_TRANSFER, ...UNPAIRED_TRANSFER, ...REMAINDER].sort(
    (left, right) =>
      right.occurredAt - left.occurredAt || left.id.localeCompare(right.id),
  );
