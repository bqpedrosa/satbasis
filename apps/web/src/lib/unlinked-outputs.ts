import {
  type ChainStateUtxo,
  deriveUnlinkedOutputs,
  type LedgerEvent,
  type Source,
} from "@satbasis/core";

export type WalletUnlinkedOutputs = {
  sourceId: string;
  label: string;
  count: number;
  sats: number;
};

type DeriveWalletUnlinkedOutputsOptions = {
  sources: readonly Source[];
  events: readonly LedgerEvent[];
  chainState: readonly ChainStateUtxo[];
  deletedEventIds: readonly string[];
};

export const deriveWalletUnlinkedOutputs = ({
  sources,
  events,
  chainState,
  deletedEventIds,
}: DeriveWalletUnlinkedOutputsOptions): WalletUnlinkedOutputs[] => {
  const byWallet = new Map(
    deriveUnlinkedOutputs({
      outputs: chainState,
      events,
      deletedEventIds,
    }).map((entry) => [entry.walletId, entry] as const),
  );

  return sources
    .filter((source) => source.kind === "wallet" && source.status === "active")
    .flatMap((source) => {
      const entry = byWallet.get(source.id);

      return entry === undefined
        ? []
        : [
            {
              sourceId: source.id,
              label: source.label,
              count: entry.count,
              sats: entry.sats,
            },
          ];
    });
};
