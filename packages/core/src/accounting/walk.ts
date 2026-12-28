import type {
  BasisProvenance,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  TransferEvent,
} from "../contract";
import {
  type ApplicableGroup,
  compareLedgerEvents,
  feeReadingOutflowIds,
  isTransfer,
  movedSatsOf,
  resolveGroups,
  type TransferGroup,
} from "../ledger";
import { allocateBasis, drawLots, type LotDraw, openLotsOnly } from "./consume";
import { type Lot, type Lots, type MovementSummary, makeLot } from "./lots";
import type { LotStrategy } from "./strategy";

export type MovementAccumulator = MovementSummary & {
  residualBasisMinor: number;
  residualSats: number;
  residualUnknownBasisSats: number;
};

export type LotConsumptionSlice = {
  acquisitionEventId: string;
  acquiredAt: number;
  sats: number;
  basis: number | null;
  basisProvenance: BasisProvenance;
};

export type LotConsumption = {
  eventId: string;
  sats: number;
  unbackedSats: number;
  slices: LotConsumptionSlice[];
};

export type VirtualOutflowDraw = {
  unbackedSats: number;
  slices: LotConsumptionSlice[];
};

export type VirtualOutflow = {
  id: string;
  sourceId: string;
  sats: number;
  appliedAt: number;
  boundAt: number;
  candidateAcquisitionEventIds: readonly string[];
};

export type LotState = {
  lots: Lot[];
  pendingOutflowSats: number;
  pendingOutflowEventIds: string[];
  brokenPairEventIds: string[];
  unbackedSats: number;
  movements: MovementAccumulator[];
  consumptions: LotConsumption[];
  appliedVirtualOutflowIds: Set<string>;
  virtualOutflowDraws: Map<string, VirtualOutflowDraw>;
};

export type LogWalk = {
  ordered: readonly LedgerEvent[];
  byId: ReadonlyMap<string, LedgerEvent>;
  strategy: LotStrategy;
  groups: readonly ApplicableGroup[];
  memberGroup: ReadonlyMap<string, ApplicableGroup>;
};

type Receiving = {
  sourceId: string | null;
  sourceLabel: string | null;
};

type Placement = {
  sats: number;
  basis: number | null;
  receiving: Receiving | null;
};

type MovePart = {
  satsBefore: number;
  basisBefore: number | null;
  placements: Placement[];
};

type PendingSegment = {
  sats: number;
  receiving: Receiving | null;
};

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

const opensNullBasisLotFor = (
  event: SelfTransferInEvent,
  byId: ReadonlyMap<string, LedgerEvent>,
  isGroupMember: boolean,
): boolean => !isGroupMember && counterpartOf(event, byId) === null;

export const opensNullBasisLot = (
  event: LedgerEvent,
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
): boolean => {
  if (event.type !== "selfTransferIn") {
    return false;
  }

  const byId = new Map(events.map((candidate) => [candidate.id, candidate]));
  const isGroupMember = resolveGroups(events, groups).some((group) =>
    group.members.some((member) => member.id === event.id),
  );

  return opensNullBasisLotFor(event, byId, isGroupMember);
};

export const sliceOf = (
  draw: LotDraw,
  sats: number,
  basis: number | null,
): LotConsumptionSlice => ({
  acquisitionEventId: draw.lot.acquisitionEventId,
  acquiredAt: draw.lot.acquiredAt,
  sats,
  basis,
  basisProvenance: draw.lot.basisProvenance,
});

const consume = (
  state: LotState,
  event: LedgerEvent,
  sats: number,
  strategy: LotStrategy,
): void => {
  const atSource = state.lots.filter((lot) => lot.sourceId === event.sourceId);
  const { draws, unbackedSats } = drawLots(atSource, sats, strategy);

  state.unbackedSats += unbackedSats;
  state.consumptions.push({
    eventId: event.id,
    sats,
    unbackedSats,
    slices: draws.map((draw) => sliceOf(draw, draw.sats, draw.basis)),
  });
  state.lots = openLotsOnly(state.lots);
};

const placeDraw = (
  draw: LotDraw,
  movedSats: number,
  segments: readonly PendingSegment[],
): Placement[] => {
  const movedBasis = allocateBasis(draw.basis, draw.sats, movedSats);
  let allocated = 0;

  return segments.map((segment, index) => {
    if (movedBasis === null) {
      return { sats: segment.sats, basis: null, receiving: segment.receiving };
    }

    const basis =
      index === segments.length - 1
        ? movedBasis - allocated
        : (allocateBasis(movedBasis, movedSats, segment.sats) ?? 0);

    allocated += basis;

    return { sats: segment.sats, basis, receiving: segment.receiving };
  });
};

const applyPlacements = (
  state: LotState,
  parts: ReadonlyMap<Lot, MovePart>,
): void => {
  const next: Lot[] = [];

  for (const lot of state.lots) {
    const part = parts.get(lot);

    if (part === undefined) {
      next.push(lot);
      continue;
    }

    const wholeLotMoved =
      lot.satsRemaining === 0 &&
      part.placements.length === 1 &&
      part.placements[0]?.sats === part.satsBefore &&
      part.placements[0]?.receiving !== null;

    if (wholeLotMoved) {
      const placement = part.placements[0] as Placement;

      lot.satsRemaining = part.satsBefore;
      lot.basisMinor = part.basisBefore;
      lot.sourceId = (placement.receiving as Receiving).sourceId;
      lot.sourceLabel = (placement.receiving as Receiving).sourceLabel;
      next.push(lot);
      continue;
    }

    if (lot.satsRemaining > 0) {
      next.push(lot);
    }

    for (const placement of part.placements) {
      if (placement.receiving === null || placement.sats <= 0) {
        continue;
      }

      next.push({
        acquisitionEventId: lot.acquisitionEventId,
        acquiredAt: lot.acquiredAt,
        sourceId: placement.receiving.sourceId,
        sourceLabel: placement.receiving.sourceLabel,
        sats: placement.sats,
        satsRemaining: placement.sats,
        basisMinor: placement.basis,
        basisProvenance: lot.basisProvenance,
      });
    }
  }

  state.lots = next;
};

const moveOutflow = (
  state: LotState,
  outflow: SelfTransferOutEvent,
  movedSatsTotal: number,
  strategy: LotStrategy,
  nextPlacements: (movedSats: number) => PendingSegment[],
  recordResidual?: (sats: number, basis: number | null) => void,
): void => {
  const atSource = state.lots.filter(
    (lot) => lot.sourceId === outflow.sourceId,
  );
  const { draws, unbackedSats } = drawLots(atSource, outflow.sats, strategy);
  const parts = new Map<Lot, MovePart>();
  const tailSlices: LotConsumptionSlice[] = [];
  let tailSats = 0;
  let toMove = movedSatsTotal;

  state.unbackedSats += unbackedSats;

  for (const draw of draws) {
    const movedSats = Math.min(draw.sats, toMove);
    const placements = placeDraw(draw, movedSats, nextPlacements(movedSats));

    for (const placement of placements) {
      if (placement.receiving === null) {
        recordResidual?.(placement.sats, placement.basis);
      }
    }

    const restSats = draw.sats - movedSats;

    if (restSats > 0) {
      const movedBasis = allocateBasis(draw.basis, draw.sats, movedSats);

      tailSlices.push(
        sliceOf(
          draw,
          restSats,
          draw.basis === null ? null : draw.basis - (movedBasis ?? 0),
        ),
      );
      tailSats += restSats;
    }

    parts.set(draw.lot, {
      satsBefore: draw.satsBefore,
      basisBefore: draw.basisBefore,
      placements,
    });
    toMove -= movedSats;
  }

  if (tailSats > 0) {
    state.consumptions.push({
      eventId: outflow.id,
      sats: tailSats,
      unbackedSats: 0,
      slices: tailSlices,
    });
  }

  applyPlacements(state, parts);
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
  walk: LogWalk,
): void => {
  const group = walk.memberGroup.get(event.id);

  if (group !== undefined) {
    const entry = group.plan.entries.find(
      (candidate) => candidate.outflowId === event.id,
    );

    if (entry !== undefined) {
      const accumulator = state.movements.find(
        (candidate) => candidate.groupId === group.group.id,
      );
      let segmentIndex = 0;
      let segmentRemaining = entry.segments[0]?.sats ?? 0;

      moveOutflow(
        state,
        event,
        entry.movedSats,
        walk.strategy,
        (movedSats) => {
          const placements: PendingSegment[] = [];
          let left = movedSats;

          while (left > 0) {
            const segment = entry.segments[segmentIndex];

            if (segment === undefined) {
              placements.push({ sats: left, receiving: null });
              break;
            }

            const take = Math.min(left, segmentRemaining);

            if (take > 0) {
              const inflow = group.inflowById.get(segment.inflowId);

              placements.push({
                sats: take,
                receiving:
                  inflow === undefined
                    ? null
                    : {
                        sourceId: inflow.sourceId,
                        sourceLabel: inflow.sourceLabel,
                      },
              });
              left -= take;
              segmentRemaining -= take;
            }

            if (segmentRemaining === 0) {
              segmentIndex += 1;
              segmentRemaining = entry.segments[segmentIndex]?.sats ?? 0;
            }
          }

          return placements;
        },
        (sats, basis) => {
          if (accumulator === undefined) {
            return;
          }

          accumulator.residualSats += sats;

          if (basis === null) {
            accumulator.residualUnknownBasisSats += sats;
            return;
          }

          accumulator.residualBasisMinor += basis;
        },
      );
    }

    return;
  }

  const counterpart = counterpartOf(event, walk.byId);

  if (counterpart !== null) {
    let counterpartRemaining = counterpart.sats;

    moveOutflow(
      state,
      event,
      movedSatsOf(event, feeReadingOutflowIds([event])),
      walk.strategy,
      (movedSats) => {
        const placements: PendingSegment[] = [];
        let left = movedSats;
        const placed = Math.min(left, counterpartRemaining);

        if (placed > 0) {
          placements.push({
            sats: placed,
            receiving: {
              sourceId: counterpart.sourceId,
              sourceLabel: counterpart.sourceLabel,
            },
          });
          left -= placed;
          counterpartRemaining -= placed;
        }

        if (left > 0) {
          placements.push({ sats: left, receiving: null });
        }

        return placements;
      },
    );
    return;
  }

  if (event.pairingStatus === "paired") {
    state.brokenPairEventIds.push(event.id);
  }

  if (
    event.pairingStatus === "unpaired" ||
    event.pairingStatus === "disposed"
  ) {
    consume(state, event, event.sats, walk.strategy);
    return;
  }

  state.pendingOutflowSats += event.sats;
  state.pendingOutflowEventIds.push(event.id);
};

const applyInflow = (
  state: LotState,
  event: SelfTransferInEvent,
  walk: LogWalk,
): void => {
  if (!opensNullBasisLotFor(event, walk.byId, walk.memberGroup.has(event.id))) {
    return;
  }

  if (event.pairingStatus === "paired") {
    state.brokenPairEventIds.push(event.id);
  }

  openUnresolvedInflow(state, event);
};

export const createLotState = (
  movements: readonly MovementAccumulator[] = [],
): LotState => ({
  lots: [],
  pendingOutflowSats: 0,
  pendingOutflowEventIds: [],
  brokenPairEventIds: [],
  unbackedSats: 0,
  movements: movements.map((movement) => ({ ...movement })),
  consumptions: [],
  appliedVirtualOutflowIds: new Set(),
  virtualOutflowDraws: new Map(),
});

export const orderLog = (
  events: readonly LedgerEvent[],
  strategy: LotStrategy,
  groups: readonly TransferGroup[],
): LogWalk => {
  const ordered = [...events].sort(compareLedgerEvents);
  const applicable = resolveGroups(ordered, groups);
  const memberGroup = new Map<string, ApplicableGroup>();

  for (const group of applicable) {
    for (const member of group.members) {
      memberGroup.set(member.id, group);
    }
  }

  return {
    ordered,
    byId: new Map(ordered.map((event) => [event.id, event])),
    strategy,
    groups: applicable,
    memberGroup,
  };
};

export const initialMovements = (walk: LogWalk): MovementAccumulator[] =>
  walk.groups.map((group) => {
    const reading = group.plan.reading;

    if (reading.outcome !== "accepted") {
      return {
        groupId: group.group.id,
        outflowSats: 0,
        outflowNetSats: 0,
        inflowSats: 0,
        unplacedSats: 0,
        unplacedBasisMinor: null,
        residualBasisMinor: 0,
        residualSats: 0,
        residualUnknownBasisSats: 0,
      };
    }

    return {
      groupId: group.group.id,
      outflowSats: reading.outflowSats,
      outflowNetSats: reading.outflowNetSats,
      inflowSats: reading.inflowSats,
      unplacedSats: reading.unplacedSats,
      unplacedBasisMinor: null,
      residualBasisMinor: 0,
      residualSats: 0,
      residualUnknownBasisSats: 0,
    };
  });

const applyEvent = (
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
      consume(state, event, event.sats, walk.strategy);
      break;
    }
    case "selfTransferOut": {
      applyOutflow(state, event, walk);
      break;
    }
    case "selfTransferIn": {
      applyInflow(state, event, walk);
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
    pendingOutflowEventIds: state.pendingOutflowEventIds,
    brokenPairEventIds: state.brokenPairEventIds,
    unbackedSats: state.unbackedSats,
    movements: state.movements.map((movement) => ({
      groupId: movement.groupId,
      outflowSats: movement.outflowSats,
      outflowNetSats: movement.outflowNetSats,
      inflowSats: movement.inflowSats,
      unplacedSats: movement.unplacedSats,
      unplacedBasisMinor:
        movement.unplacedSats === 0 ||
        movement.residualSats < movement.unplacedSats ||
        movement.residualUnknownBasisSats > 0
          ? null
          : movement.residualBasisMinor,
    })),
  };
};
