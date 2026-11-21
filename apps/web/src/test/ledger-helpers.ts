import {
  isTransfer,
  type LedgerEvent,
  type TransferEvent,
} from "@zk-sats/core";

export const transferAt = (
  events: readonly LedgerEvent[] | null | undefined,
  id: string,
): TransferEvent | null => {
  const event = events?.find((candidate) => candidate.id === id);

  return event !== undefined && isTransfer(event) ? event : null;
};
