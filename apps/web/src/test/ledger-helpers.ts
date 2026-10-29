import {
  groupLedgerEvents,
  isTransfer,
  type LedgerEvent,
  type TransferEvent,
  type TransferGroup,
} from "@zk-sats/core";

const GROUPED_AT = 1_700_000_000_000;

export const transferAt = (
  events: readonly LedgerEvent[] | null | undefined,
  id: string,
): TransferEvent | null => {
  const event = events?.find((candidate) => candidate.id === id);

  return event !== undefined && isTransfer(event) ? event : null;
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
