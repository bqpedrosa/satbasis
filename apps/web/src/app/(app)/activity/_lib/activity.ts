import type { LedgerEvent, LedgerEventType } from "@zk-sats/core";
import { formatBtc } from "@/lib";

export type LedgerMovement = {
  key: string;
  event: LedgerEvent;
  counterpart: LedgerEvent | null;
  paired: boolean;
};

export const isTransfer = (event: LedgerEvent): boolean =>
  event.type === "selfTransferOut" || event.type === "selfTransferIn";

export const isIncoming = (event: LedgerEvent): boolean =>
  event.type === "acquisition" ||
  event.type === "selfTransferIn" ||
  event.type === "unknownBasisAcquisition";

export const isUnpairedTransfer = (event: LedgerEvent): boolean =>
  isTransfer(event) && event.pairedEventId === null;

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
    .map((event) => ({
      key: event.id,
      event,
      counterpart:
        event.pairedEventId === null
          ? null
          : (byId.get(event.pairedEventId) ?? null),
      paired: event.pairedEventId !== null,
    }));
};

export const getPairCandidates = (
  event: LedgerEvent,
  events: LedgerEvent[],
): LedgerEvent[] => {
  if (!isUnpairedTransfer(event)) {
    return [];
  }

  const wanted: LedgerEventType =
    event.type === "selfTransferOut" ? "selfTransferIn" : "selfTransferOut";

  return events.filter(
    (candidate) =>
      candidate.id !== event.id &&
      candidate.type === wanted &&
      candidate.pairedEventId === null,
  );
};

export const getFiatAmountMinor = (event: LedgerEvent): number | null => {
  if (event.amountMinor === 0) {
    return null;
  }

  return event.type === "disposal" ? event.amountMinor : -event.amountMinor;
};

export const formatSignedBtc = (
  sats: number,
  locale: string,
  incoming: boolean,
): string => `${incoming ? "+" : "-"}₿${formatBtc(Math.abs(sats), locale)}`;
