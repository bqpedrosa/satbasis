import {
  type Address,
  boundaryStateOf,
  type ChainBoundaryState,
  type ChainStateUtxo,
  type Source,
  storedGapState,
  type WalletChain,
  type WalletCoverage,
} from "@satbasis/core";

export type WalletChainSummary = {
  addresses: number;
  outputs: number;
  sats: number;
  walkedTo: number | null;
  boundaryState: ChainBoundaryState;
  gapProven: boolean;
  coveredAt: number | null;
};

export type WalletSummary = {
  addresses: number;
  outputs: number;
  sats: number;
  offersExtension: boolean;
  chains: {
    external: WalletChainSummary;
    internal: WalletChainSummary;
  };
};

export type WalletShortWalk = {
  sourceId: string;
  label: string;
  unprovenChains: number;
};

const CHAIN_KEYS: Record<WalletChain, "external" | "internal"> = {
  0: "external",
  1: "internal",
};

const emptyChain = (): WalletChainSummary => ({
  addresses: 0,
  outputs: 0,
  sats: 0,
  walkedTo: null,
  boundaryState: boundaryStateOf(false, false, false),
  gapProven: false,
  coveredAt: null,
});

const lastAddress = (addresses: readonly Address[]): Address | null =>
  addresses.reduce<Address | null>(
    (last, address) =>
      last === null || address.index > last.index ? address : last,
    null,
  );

export const summariseWalletChainState = (
  addresses: readonly Address[],
  utxos: readonly ChainStateUtxo[],
  coverage: readonly WalletCoverage[] = [],
): WalletSummary => {
  const chainOfAddress = new Map(
    addresses.map((address) => [address.id, address.chain]),
  );
  const coveredAt = new Map(
    coverage.map((row) => [row.chain, row.coveredAt] as const),
  );
  const chains = {
    external: emptyChain(),
    internal: emptyChain(),
  };

  for (const chain of [0, 1] as const) {
    const chainAddresses = addresses.filter(
      (address) => address.chain === chain,
    );
    const chainUtxos = utxos.filter(
      (utxo) =>
        chainOfAddress.get(utxo.addressId) === chain &&
        utxo.spentByTxid === null,
    );
    const gap = storedGapState(chainAddresses);
    const last = lastAddress(chainAddresses);

    chains[CHAIN_KEYS[chain]] = {
      addresses: chainAddresses.length,
      outputs: chainUtxos.length,
      sats: chainUtxos.reduce((total, utxo) => total + utxo.valueSats, 0),
      walkedTo: last?.index ?? null,
      boundaryState: boundaryStateOf(gap.gapProven, last?.used ?? false, false),
      gapProven: gap.gapProven,
      coveredAt: coveredAt.get(chain) ?? null,
    };
  }

  return {
    addresses: chains.external.addresses + chains.internal.addresses,
    outputs: chains.external.outputs + chains.internal.outputs,
    sats: chains.external.sats + chains.internal.sats,
    offersExtension: !chains.external.gapProven || !chains.internal.gapProven,
    chains,
  };
};

export const deriveWalletShortWalks = (
  sources: readonly Source[],
  summaries: Readonly<Record<string, WalletSummary>>,
): WalletShortWalk[] =>
  sources
    .filter((source) => source.kind === "wallet" && source.status === "active")
    .flatMap((source) => {
      const summary = summaries[source.id];

      if (summary === undefined) {
        return [];
      }

      const unprovenChains = [
        summary.chains.external,
        summary.chains.internal,
      ].filter((chain) => !chain.gapProven).length;

      return unprovenChains === 0
        ? []
        : [{ sourceId: source.id, label: source.label, unprovenChains }];
    });
