import {
  isTransfer,
  type LedgerEvent,
  type TransferEvent,
} from "@zk-sats/core";
import { formatBtc } from "@/lib";

export type LedgerMovement = {
  key: string;
  event: LedgerEvent;
  counterpart: LedgerEvent | null;
  paired: boolean;
};

export const isIncoming = (event: LedgerEvent): boolean =>
  event.type === "acquisition" ||
  event.type === "selfTransferIn" ||
  event.type === "unknownBasisAcquisition";

export const isUnpairedTransfer = (
  event: LedgerEvent,
): event is TransferEvent => isTransfer(event) && event.pairedEventId === null;

export const buildLedgerMovements = (
  events: LedgerEvent[],
): LedgerMovement[] => {
  const byId = new Map(events.map((event) => [event.id, event]));

  return events
    .filter(
      (event) =>
        !(
          event.type === "selfTransferIn" &&
          event.pairedEventId !== null &&
          byId.has(event.pairedEventId)
        ),
    )
    .map((event) => {
      const pairedEventId = isTransfer(event) ? event.pairedEventId : null;

      return {
        key: event.id,
        event,
        counterpart:
          pairedEventId === null ? null : (byId.get(pairedEventId) ?? null),
        paired: pairedEventId !== null,
      };
    });
};

export const getPairCandidates = (
  event: LedgerEvent,
  events: LedgerEvent[],
): TransferEvent[] => {
  if (!isUnpairedTransfer(event)) {
    return [];
  }

  return events.filter(
    (candidate): candidate is TransferEvent =>
      isTransfer(candidate) &&
      candidate.type !== event.type &&
      candidate.pairedEventId === null,
  );
};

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
