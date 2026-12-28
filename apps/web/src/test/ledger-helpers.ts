import {
  groupLedgerEvents,
  isTransfer,
  LEDGER_EVENT_ID_NAMESPACE,
  type LedgerEvent,
  makeLedgerEventId,
  type SelfTransferOutEvent,
  type TransferEvent,
  type TransferGroup,
  type UnknownBasisAcquisitionEvent,
} from "@satbasis/core";

const GROUPED_AT = 1_700_000_000_000;

export const WALLET_SPEND_TXID =
  "b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7";

export const flooredOutflowEvent = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => {
  const sourceId = overrides.sourceId ?? "wallet_floor";
  const txid = overrides.txid ?? WALLET_SPEND_TXID;
  const externalId = `${sourceId}:${txid}`;

  return {
    id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
    type: "selfTransferOut",
    occurredAt: 1_700_000_060_000,
    updatedAt: 1_700_000_060_000,
    settlementCurrency: "USD",
    sats: 100_000,
    feeSats: 500,
    description: null,
    note: null,
    sourceId,
    sourceLabel: "Cold wallet",
    counterparty: null,
    externalId,
    txid,
    pairingStatus: "paired",
    pairedEventId: null,
    ...overrides,
  };
};

export const transferAt = (
  events: readonly LedgerEvent[] | null | undefined,
  id: string,
): TransferEvent | null => {
  const event = events?.find((candidate) => candidate.id === id);

  return event !== undefined && isTransfer(event) ? event : null;
};

export const pairedDemoTransfer = (
  events: readonly LedgerEvent[],
): { outflow: TransferEvent; inflow: TransferEvent } => {
  const outflow = transferAt(events, "evt_transfer_out_paired");
  const inflow = transferAt(events, "evt_transfer_in_paired");

  if (outflow === null || inflow === null) {
    throw new Error("the fixture must carry the paired transfer");
  }

  return { outflow, inflow };
};

export const groupMovement = (movement: {
  events: readonly LedgerEvent[];
  outflows: readonly TransferEvent[];
  inflows: readonly TransferEvent[];
}): { events: LedgerEvent[]; group: TransferGroup } => {
  const result = groupLedgerEvents({
    events: movement.events,
    groups: [],
    outflowIds: movement.outflows.map((event) => event.id),
    inflowIds: movement.inflows.map((event) => event.id),
    now: GROUPED_AT,
  });

  if (result.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  return { events: result.events, group: result.group };
};

export const pendingOutflowEvent = (
  events: readonly LedgerEvent[],
): LedgerEvent => {
  const unpaired = events.find(
    (event) => event.id === "evt_transfer_out_unpaired",
  );

  if (unpaired?.type !== "selfTransferOut") {
    throw new Error("the fixture must carry an unpaired outflow");
  }

  return {
    ...unpaired,
    id: "evt_transfer_out_pending",
    sats: 251_000,
    pairingStatus: "pending",
  };
};

export const pendingInflowEvent = (
  events: readonly LedgerEvent[],
): LedgerEvent => {
  const unpaired = events.find(
    (event) => event.id === "evt_transfer_in_unpaired",
  );

  if (unpaired?.type !== "selfTransferIn") {
    throw new Error("the fixture must carry an unpaired inflow");
  }

  return {
    ...unpaired,
    id: "evt_transfer_in_pending",
    sats: 251_000,
    pairingStatus: "pending",
  };
};

export const receiptWithoutAmount = (
  events: readonly LedgerEvent[],
): UnknownBasisAcquisitionEvent => {
  const receipt = events.find((event) => event.id === "evt_receipt_unknown");

  if (receipt?.type !== "unknownBasisAcquisition") {
    throw new Error("the fixture must carry a receipt");
  }

  return {
    ...receipt,
    id: "evt_receipt_without_amount",
    amountMinor: null,
  };
};
