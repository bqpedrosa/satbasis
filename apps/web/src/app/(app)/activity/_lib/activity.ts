import {
  claimedEventIds,
  isOpenInflow,
  isOpenOutflow,
  isReDecidableReceipt,
  isTransfer,
  isWalletSpendOutflow,
  type LedgerEvent,
  type PairingStatus,
  readMovement,
  resolveGroups,
  type SelfTransferInEvent,
  type Source,
  type TransferEvent,
  type TransferGroup,
  type UnderivedSpend,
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

const hasValidCounterpart = (
  event: SelfTransferInEvent,
  events: readonly LedgerEvent[],
): boolean => {
  if (event.pairingStatus !== "paired" || event.pairedEventId === null) {
    return false;
  }

  const counterpart = events.find(
    (candidate) => candidate.id === event.pairedEventId,
  );

  return (
    counterpart !== undefined &&
    isTransfer(counterpart) &&
    counterpart.pairingStatus === "paired" &&
    counterpart.pairedEventId === event.id &&
    counterpart.type !== event.type
  );
};

export const opensNullBasisLot = (
  event: LedgerEvent,
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
): boolean => {
  if (event.type !== "selfTransferIn") {
    return false;
  }

  const isGroupMember = resolveGroups(events, groups).some((group) =>
    group.members.some((member) => member.id === event.id),
  );

  return !isGroupMember && !hasValidCounterpart(event, events);
};

export const isSourceRemoved = (
  sourceId: string | null,
  storedSources: readonly Source[] | null,
): boolean =>
  sourceId !== null &&
  storedSources !== null &&
  !storedSources.some((source) => source.id === sourceId);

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
  counterparts: ReadonlyMap<string, LedgerEvent> = new Map(),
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
          pairedEventId === null || membership.has(event.id)
            ? null
            : (byId.get(pairedEventId) ??
              counterparts.get(pairedEventId) ??
              null),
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
  if (isTransfer(event) || event.amountMinor === null) {
    return null;
  }

  if (event.amountMinor === 0) {
    return 0;
  }

  return event.type === "disposal" ? event.amountMinor : -event.amountMinor;
};

export const formatSignedBtc = (
  sats: number,
  locale: string,
  incoming: boolean,
): string => `${incoming ? "+" : "-"}₿${formatBtc(Math.abs(sats), locale)}`;

export type ResidueReading = {
  spentSats: number;
  ownSats: number;
  feeSats: number;
};

export const residueOf = (
  event: LedgerEvent | null,
  entries: ReadonlyMap<string, UnderivedSpend>,
): ResidueReading | null => {
  if (
    event === null ||
    event.sourceId === null ||
    event.txid === null ||
    event.feeSats === null
  ) {
    return null;
  }

  if (!isWalletSpendOutflow(event, event.sourceId)) {
    return null;
  }

  const entry = entries.get(event.txid);

  return entry === undefined
    ? null
    : {
        spentSats: entry.spentSats,
        ownSats: entry.ownSats,
        feeSats: event.feeSats,
      };
};
