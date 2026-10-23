import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  TransferEvent,
} from "../contract";
import { isTransfer } from "../ledger";
import { allocateBasis, drawLots, openLotsOnly } from "./consume";
import { type Lot, type Lots, makeLot } from "./lots";
import type { LotStrategy } from "./strategy";

export type LotState = {
  lots: Lot[];
  pendingOutflowSats: number;
  brokenPairEventIds: string[];
  unbackedSats: number;
};

export type LogWalk = {
  ordered: readonly LedgerEvent[];
  byId: ReadonlyMap<string, LedgerEvent>;
  strategy: LotStrategy;
};

type MovePart = {
  satsBefore: number;
  basisBefore: number | null;
  drawnSats: number;
  movedSats: number;
  movedBasis: number | null;
};

const byOccurredAtThenId = (left: LedgerEvent, right: LedgerEvent): number =>
  left.occurredAt - right.occurredAt ||
  (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

const counterpartOf = (
  event: TransferEvent,
  byId: ReadonlyMap<string, LedgerEvent>,
): TransferEvent | null => {
  if (event.pairingStatus !== "paired" || event.pairedEventId === null) {
    return null;
  }

  const counterpart = byId.get(event.pairedEventId);

  if (
    counterpart === undefined ||
    !isTransfer(counterpart) ||
    counterpart.pairingStatus !== "paired" ||
    counterpart.pairedEventId !== event.id ||
    counterpart.type === event.type
  ) {
    return null;
  }

  return counterpart;
};

const consume = (
  state: LotState,
  sats: number,
  strategy: LotStrategy,
): void => {
  const { unbackedSats } = drawLots(state.lots, sats, strategy);

  state.unbackedSats += unbackedSats;
  state.lots = openLotsOnly(state.lots);
};

const move = (
  state: LotState,
  outflow: SelfTransferOutEvent,
  receiving: SelfTransferInEvent | SelfTransferOutEvent,
  strategy: LotStrategy,
): void => {
  const feeSats = Math.min(outflow.feeSats ?? 0, outflow.sats);
  const atSource = state.lots.filter(
    (lot) => lot.sourceId === outflow.sourceId,
  );
  const { draws, unbackedSats } = drawLots(atSource, outflow.sats, strategy);
  const parts = new Map<Lot, MovePart>();
  let toMove = outflow.sats - feeSats;

  state.unbackedSats += unbackedSats;

  for (const draw of draws) {
    const movedSats = Math.min(draw.sats, toMove);
    const movedBasis =
      draw.basis === null
        ? null
        : movedSats === draw.sats
          ? draw.basis
          : allocateBasis(draw.basis, draw.sats, movedSats);

    parts.set(draw.lot, {
      satsBefore: draw.satsBefore,
      basisBefore: draw.basisBefore,
      drawnSats: draw.sats,
      movedSats,
      movedBasis,
    });
    toMove -= movedSats;
  }

  const next: Lot[] = [];

  for (const lot of state.lots) {
    const part = parts.get(lot);

    if (part === undefined) {
      next.push(lot);
      continue;
    }

    if (lot.satsRemaining === 0 && part.movedSats === part.drawnSats) {
      lot.satsRemaining = part.satsBefore;
      lot.basisMinor = part.basisBefore;
      lot.sourceId = receiving.sourceId;
      lot.sourceLabel = receiving.sourceLabel;
      next.push(lot);
      continue;
    }

    if (lot.satsRemaining > 0) {
      next.push(lot);
    }

    if (part.movedSats > 0) {
      next.push({
        acquisitionEventId: lot.acquisitionEventId,
        acquiredAt: lot.acquiredAt,
        sourceId: receiving.sourceId,
        sourceLabel: receiving.sourceLabel,
        sats: part.movedSats,
        satsRemaining: part.movedSats,
        basisMinor: part.movedBasis,
        basisProvenance: lot.basisProvenance,
      });
    }
  }

  state.lots = next;
};

const openUnresolvedInflow = (
  state: LotState,
  event: SelfTransferInEvent,
): void => {
  state.lots.push(makeLot(event, null, "unknown"));
};

const applyOutflow = (
  state: LotState,
  event: SelfTransferOutEvent,
  byId: ReadonlyMap<string, LedgerEvent>,
  strategy: LotStrategy,
): void => {
  const counterpart = counterpartOf(event, byId);

  if (counterpart !== null) {
    move(state, event, counterpart, strategy);
    return;
  }

  if (event.pairingStatus === "paired") {
    state.brokenPairEventIds.push(event.id);
  }

  if (event.pairingStatus === "unpaired") {
    consume(state, event.sats, strategy);
    return;
  }

  state.pendingOutflowSats += event.sats;
};

const applyInflow = (
  state: LotState,
  event: SelfTransferInEvent,
  byId: ReadonlyMap<string, LedgerEvent>,
): void => {
  if (event.pairingStatus === "paired") {
    if (counterpartOf(event, byId) !== null) {
      return;
    }

    state.brokenPairEventIds.push(event.id);
  }

  openUnresolvedInflow(state, event);
};

export const createLotState = (): LotState => ({
  lots: [],
  pendingOutflowSats: 0,
  brokenPairEventIds: [],
  unbackedSats: 0,
});

export const orderLog = (
  events: readonly LedgerEvent[],
  strategy: LotStrategy,
): LogWalk => {
  const ordered = [...events].sort(byOccurredAtThenId);

  return {
    ordered,
    byId: new Map(ordered.map((event) => [event.id, event])),
    strategy,
  };
};

export const applyEvent = (
  state: LotState,
  event: LedgerEvent,
  walk: LogWalk,
): void => {
  switch (event.type) {
    case "acquisition": {
      state.lots.push(makeLot(event, event.amountMinor, event.basisProvenance));
      break;
    }
    case "unknownBasisAcquisition": {
      state.lots.push(
        makeLot(
          event,
          event.amountMinor,
          event.amountMinor === null ? "unknown" : event.basisProvenance,
        ),
      );
      break;
    }
    case "disposal": {
      consume(state, event.sats, walk.strategy);
      break;
    }
    case "selfTransferOut": {
      applyOutflow(state, event, walk.byId, walk.strategy);
      break;
    }
    case "selfTransferIn": {
      applyInflow(state, event, walk.byId);
      break;
    }
  }
};

export const advanceTo = (
  state: LotState,
  walk: LogWalk,
  from: number,
  through: number,
): number => {
  let index = from;

  while (index < walk.ordered.length) {
    const event = walk.ordered[index] as LedgerEvent;

    if (event.occurredAt > through) {
      break;
    }

    applyEvent(state, event, walk);
    index += 1;
  }

  return index;
};

export const holdingsSats = (state: LotState): number =>
  state.lots.reduce((total, lot) => total + lot.satsRemaining, 0);

export const summariseLots = (state: LotState): Lots => {
  const lots = openLotsOnly(state.lots);

  return {
    lots,
    totalBasisMinor: lots.reduce(
      (total, lot) => total + (lot.basisMinor ?? 0),
      0,
    ),
    unknownBasisSats: lots.reduce(
      (total, lot) => total + (lot.basisMinor === null ? lot.satsRemaining : 0),
      0,
    ),
    pendingOutflowSats: state.pendingOutflowSats,
    brokenPairEventIds: state.brokenPairEventIds,
    unbackedSats: state.unbackedSats,
  };
};
