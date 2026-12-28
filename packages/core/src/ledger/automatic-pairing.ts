import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "../contract";
import { claimedEventIds, readMovement, type TransferGroup } from "./group";

export type ProduceAutomaticPairingOptions = {
  events: readonly LedgerEvent[];
  groups: readonly TransferGroup[];
  now: number;
};

const isEligibleOutflow = (
  event: LedgerEvent,
  claimed: ReadonlySet<string>,
): event is SelfTransferOutEvent =>
  event.type === "selfTransferOut" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null &&
  event.txid !== null &&
  !claimed.has(event.id);

const isEligibleInflow = (
  event: LedgerEvent,
  claimed: ReadonlySet<string>,
): event is SelfTransferInEvent =>
  event.type === "selfTransferIn" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null &&
  event.txid !== null &&
  !claimed.has(event.id);

type Candidates = {
  outflows: SelfTransferOutEvent[];
  inflows: SelfTransferInEvent[];
};

export const produceAutomaticPairing = ({
  events,
  groups,
  now,
}: ProduceAutomaticPairingOptions): LedgerEvent[] => {
  const claimed = claimedEventIds(groups);
  const byTxid = new Map<string, Candidates>();

  for (const event of events) {
    if (event.txid === null) {
      continue;
    }

    const candidates = byTxid.get(event.txid) ?? {
      outflows: [],
      inflows: [],
    };

    if (isEligibleOutflow(event, claimed)) {
      candidates.outflows.push(event);
      byTxid.set(event.txid, candidates);
    } else if (isEligibleInflow(event, claimed)) {
      candidates.inflows.push(event);
      byTxid.set(event.txid, candidates);
    }
  }

  const updates: LedgerEvent[] = [];

  for (const { outflows, inflows } of byTxid.values()) {
    if (outflows.length !== 1 || inflows.length !== 1) {
      continue;
    }

    const outflow = outflows[0];
    const inflow = inflows[0];

    if (outflow === undefined || inflow === undefined) {
      continue;
    }

    if (readMovement([outflow, inflow]).outcome === "refused") {
      continue;
    }

    updates.push(
      {
        ...outflow,
        pairingStatus: "paired",
        pairedEventId: inflow.id,
        updatedAt: now,
      },
      {
        ...inflow,
        pairingStatus: "paired",
        pairedEventId: outflow.id,
        updatedAt: now,
      },
    );
  }

  return updates;
};
