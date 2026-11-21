import type {
  AcquisitionEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";

const T0 = 1_700_000_000_000;
const DAY_MS = 86_400_000;

export const CONSOLIDATION_SOURCE_ID = "src_exchange";
export const CONSOLIDATION_DESTINATION_ID = "src_cold";
const SOURCE_LABELS: Record<string, string> = {
  [CONSOLIDATION_SOURCE_ID]: "Exchange",
  [CONSOLIDATION_DESTINATION_ID]: "Cold storage",
};

const sourceLabel = (sourceId: string): string =>
  SOURCE_LABELS[sourceId] ?? sourceId;

const base = (
  id: string,
  occurredAt: number,
  sourceId: string,
  sats: number,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "EUR",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel: sourceLabel(sourceId),
  counterparty: null,
  externalId: `buy_${id}`,
  txid: null,
  amountMinor: 0,
  basisProvenance: "recorded",
  classification: null,
});

const outflow = (
  id: string,
  occurredAt: number,
  sats: number,
  feeSats: number | null,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "EUR",
  sats,
  feeSats,
  description: null,
  note: null,
  sourceId: CONSOLIDATION_SOURCE_ID,
  sourceLabel: sourceLabel(CONSOLIDATION_SOURCE_ID),
  counterparty: null,
  externalId: `send_${id}`,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

const inflow = (
  id: string,
  occurredAt: number,
  sats: number,
): SelfTransferInEvent => ({
  id,
  type: "selfTransferIn",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "EUR",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: CONSOLIDATION_DESTINATION_ID,
  sourceLabel: sourceLabel(CONSOLIDATION_DESTINATION_ID),
  counterparty: null,
  externalId: `receive_${id}`,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

export type ConsolidationChain = {
  events: LedgerEvent[];
  outflows: SelfTransferOutEvent[];
  inflows: SelfTransferInEvent[];
  unknownBasisEventId: string;
};

export const makeConsolidationChain = (): ConsolidationChain => {
  const acquisitions: LedgerEvent[] = Array.from(
    { length: 14 },
    (_, index) => ({
      ...base(
        `evt_buy_${index + 1}`,
        T0 + index * 1_000,
        CONSOLIDATION_SOURCE_ID,
        100_000,
      ),
      amountMinor: 10_000 + index * 1_000,
    }),
  );
  const unknownBasis: UnknownBasisAcquisitionEvent = {
    ...base(
      "evt_unknown_15",
      T0 + 14 * 1_000,
      CONSOLIDATION_SOURCE_ID,
      100_000,
    ),
    type: "unknownBasisAcquisition",
    amountMinor: null,
    basisProvenance: "unknown",
    classification: null,
  } as UnknownBasisAcquisitionEvent;
  const outflows = Array.from({ length: 15 }, (_, index) =>
    outflow(
      `evt_consolidation_out_${index + 1}`,
      T0 + DAY_MS + index * 1_000,
      100_000,
      1_000,
    ),
  );
  const inflows = [
    inflow("evt_consolidation_in_1", T0 + 2 * DAY_MS, 742_500),
    inflow("evt_consolidation_in_2", T0 + 2 * DAY_MS + 1_000, 742_500),
  ];

  return {
    events: [...acquisitions, unknownBasis, ...outflows, ...inflows],
    outflows,
    inflows,
    unknownBasisEventId: unknownBasis.id,
  };
};

export type ShortfallMovement = {
  events: LedgerEvent[];
  outflows: SelfTransferOutEvent[];
  inflows: SelfTransferInEvent[];
};

export const makeShortfallMovement = (): ShortfallMovement => {
  const acquisitions: LedgerEvent[] = Array.from({ length: 3 }, (_, index) => ({
    ...base(
      `evt_shortfall_buy_${index + 1}`,
      T0 + index * 1_000,
      CONSOLIDATION_SOURCE_ID,
      100_000,
    ),
    amountMinor: 10_000,
  }));
  const outflows = Array.from({ length: 3 }, (_, index) =>
    outflow(
      `evt_shortfall_out_${index + 1}`,
      T0 + DAY_MS + index * 1_000,
      100_000,
      1_000,
    ),
  );
  const inflows = [inflow("evt_shortfall_in_1", T0 + 2 * DAY_MS, 290_000)];

  return {
    events: [...acquisitions, ...outflows, ...inflows],
    outflows,
    inflows,
  };
};

export type UnbackedShortfallMovement = ShortfallMovement;

export const makeUnbackedShortfallMovement = (): UnbackedShortfallMovement => {
  const acquisition: LedgerEvent = {
    ...base("evt_unbacked_buy", T0, CONSOLIDATION_SOURCE_ID, 50_000),
    amountMinor: 5_000,
  };
  const outflows = [outflow("evt_unbacked_out_1", T0 + DAY_MS, 100_000, 1_000)];
  const inflows = [inflow("evt_unbacked_in_1", T0 + 2 * DAY_MS, 90_000)];

  return {
    events: [acquisition, ...outflows, ...inflows],
    outflows,
    inflows,
  };
};

export type ExcessPair = {
  events: LedgerEvent[];
  outflow: SelfTransferOutEvent;
  inflow: SelfTransferInEvent;
};

export const makeExcessPair = (): ExcessPair => {
  const acquisition: LedgerEvent = {
    ...base("evt_excess_buy", T0, CONSOLIDATION_SOURCE_ID, 100_000),
    amountMinor: 10_000,
  };
  const excessOutflow = outflow("evt_excess_out", T0 + DAY_MS, 100_000, 1_000);
  const excessInflow = inflow("evt_excess_in", T0 + DAY_MS + 1_000, 100_000);

  return {
    events: [acquisition, excessOutflow, excessInflow],
    outflow: excessOutflow,
    inflow: excessInflow,
  };
};
