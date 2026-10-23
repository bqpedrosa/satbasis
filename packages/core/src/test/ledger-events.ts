import type {
  AcquisitionEvent,
  DisposalEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";

const EVENT_BASE = {
  occurredAt: 1_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  feeSats: null as number | null,
  description: null,
  note: null,
  counterparty: null,
  txid: null,
};

export const makeAcquisition = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  ...EVENT_BASE,
  id: "evt_buy",
  type: "acquisition",
  sats: 1_000,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  externalId: "strike_buy",
  amountMinor: 5_000,
  basisProvenance: "recorded",
  classification: null,
  ...overrides,
});

export const makeUnknownBasisAcquisition = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  ...EVENT_BASE,
  id: "evt_unknown",
  type: "unknownBasisAcquisition",
  sats: 1_000,
  sourceId: "src_cold",
  sourceLabel: "Cold",
  externalId: "onchain_receipt",
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

export const makeDisposal = (
  overrides: Partial<DisposalEvent> = {},
): DisposalEvent => ({
  ...EVENT_BASE,
  occurredAt: 2_000,
  id: "evt_sale",
  type: "disposal",
  sats: 1_000,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  counterparty: "Strike",
  externalId: "strike_sale",
  amountMinor: 6_000,
  basisProvenance: "recorded",
  ...overrides,
});

export const makeOutflow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  ...EVENT_BASE,
  occurredAt: 2_000,
  id: "evt_out",
  type: "selfTransferOut",
  sats: 1_000,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  externalId: "strike_send",
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

export const makeInflow = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  ...EVENT_BASE,
  occurredAt: 3_000,
  id: "evt_in",
  type: "selfTransferIn",
  sats: 1_000,
  sourceId: "src_cold",
  sourceLabel: "Cold",
  externalId: "onchain_receive",
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});
