import type { LedgerEvent } from "../contract";
import { isConfirmed } from "./produce";
import type { ChainStateUtxo } from "./row";
import { indexWalletSpendRows } from "./wallet-spend";

export type UnlinkedOutputs = {
  walletId: string;
  count: number;
  sats: number;
};

type DeriveUnlinkedOutputsOptions = {
  outputs: readonly ChainStateUtxo[];
  events: readonly LedgerEvent[];
  deletedEventIds: readonly string[];
};

export const deriveUnlinkedOutputs = ({
  outputs,
  events,
  deletedEventIds,
}: DeriveUnlinkedOutputsOptions): UnlinkedOutputs[] => {
  const decidedEventIds = new Set<string>([
    ...events.map((event) => event.id),
    ...deletedEventIds,
  ]);
  const walletIds = [
    ...new Set(outputs.map((output) => output.walletId)),
  ].sort();

  return walletIds.flatMap((walletId) => {
    const { spentRowsByTxid } = indexWalletSpendRows(outputs, walletId);
    let count = 0;
    let sats = 0;

    for (const output of outputs) {
      if (output.walletId !== walletId) {
        continue;
      }

      if (output.linkedEventId !== null) {
        if (!decidedEventIds.has(output.linkedEventId)) {
          count += 1;
          sats += output.valueSats;
        }

        continue;
      }

      if (!isConfirmed(output) || spentRowsByTxid.has(output.txid)) {
        continue;
      }

      count += 1;
      sats += output.valueSats;
    }

    return count === 0 ? [] : [{ walletId, count, sats }];
  });
};
