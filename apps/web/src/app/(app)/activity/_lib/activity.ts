import {
  claimedEventIds,
  isOpenInflow,
  isOpenOutflow,
  isReDecidableReceipt,
  isTransfer,
  type LedgerEvent,
  type PairingStatus,
  readMovement,
  type TransferEvent,
  type TransferGroup,
} from "@zk-sats/core";
import { formatBtc } from "@/lib";

export type LedgerMovement = {
  key: string;
  event: LedgerEvent;
  counterpart: LedgerEvent | null;
  pairingStatus: PairingStatus | null;
  group: TransferGroup | null;
};

export const isIncoming = (event: LedgerEvent): boolean =>
  event.type === "acquisition" ||
  event.type === "selfTransferIn" ||
  event.type === "unknownBasisAcquisition";

export const isTransferWithoutRecordedCounterpart = (
  event: LedgerEvent,
): event is TransferEvent => isTransfer(event) && event.pairedEventId === null;

export const isOpenTransfer = (event: LedgerEvent): event is TransferEvent =>
  isOpenOutflow(event) || isOpenInflow(event);

export const groupMembership = (
  groups: readonly TransferGroup[],
): Map<string, TransferGroup> => {
  const membership = new Map<string, TransferGroup>();

  for (const group of groups) {
    for (const id of [...group.outflowEventIds, ...group.inflowEventIds]) {
      membership.set(id, group);
    }
  }

  return membership;
};

export const buildLedgerMovements = (
  events: LedgerEvent[],
  groups: readonly TransferGroup[] = [],
): LedgerMovement[] => {
  const byId = new Map(events.map((event) => [event.id, event]));
  const membership = groupMembership(groups);

  return events
    .filter(
      (event) =>
        !(
          event.type === "selfTransferIn" &&
          ((event.pairedEventId !== null && byId.has(event.pairedEventId)) ||
            membership.has(event.id))
        ),
    )
    .map((event) => {
      const pairedEventId = isTransfer(event) ? event.pairedEventId : null;

      return {
        key: event.id,
        event,
        counterpart:
          pairedEventId === null ? null : (byId.get(pairedEventId) ?? null),
        pairingStatus: isTransfer(event) ? event.pairingStatus : null,
        group: membership.get(event.id) ?? null,
      };
    });
};

const unclaimedCandidates = (
  event: LedgerEvent,
  events: LedgerEvent[],
  groups: readonly TransferGroup[],
): LedgerEvent[] => {
  const claimed = claimedEventIds(groups);

  if (claimed.has(event.id)) {
    return [];
  }

  return events.filter(
    (candidate) => candidate.id !== event.id && !claimed.has(candidate.id),
  );
};

export const getPairCandidates = (
  event: LedgerEvent,
  events: LedgerEvent[],
  groups: readonly TransferGroup[] = [],
): TransferEvent[] =>
  isTransferWithoutRecordedCounterpart(event)
    ? unclaimedCandidates(event, events, groups).filter(
        (candidate): candidate is TransferEvent =>
          isTransferWithoutRecordedCounterpart(candidate) &&
          candidate.type !== event.type,
      )
    : [];

export const getGroupCandidates = (
  event: LedgerEvent,
  events: LedgerEvent[],
  groups: readonly TransferGroup[] = [],
): LedgerEvent[] =>
  isOpenTransfer(event)
    ? unclaimedCandidates(event, events, groups).filter(
        (candidate) =>
          isOpenTransfer(candidate) || isReDecidableReceipt(candidate),
      )
    : [];

export const balancesSingly = (
  event: TransferEvent,
  candidates: readonly TransferEvent[],
): boolean =>
  candidates.some(
    (candidate) => readMovement([event, candidate]).outcome === "accepted",
  );

export const getFiatAmountMinor = (event: LedgerEvent): number | null => {
  if (isTransfer(event)) {
    return null;
  }

  if (event.amountMinor === null || event.amountMinor === 0) {
    return null;
  }

  return event.type === "disposal" ? event.amountMinor : -event.amountMinor;
};

export const formatSignedBtc = (
  sats: number,
  locale: string,
  incoming: boolean,
): string => `${incoming ? "+" : "-"}₿${formatBtc(Math.abs(sats), locale)}`;
