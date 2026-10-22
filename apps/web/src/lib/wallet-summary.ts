"use client";

import type { Address, ChainStateUtxo, WalletChain } from "@zk-sats/core";
import { listAddresses, listUtxos } from "./db";

export type WalletChainSummary = {
  addresses: number;
  outputs: number;
  sats: number;
  walkedTo: number | null;
  boundaryUsed: boolean;
};

export type WalletSummary = {
  addresses: number;
  outputs: number;
  sats: number;
  offersDeeper: boolean;
  chains: {
    external: WalletChainSummary;
    internal: WalletChainSummary;
  };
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
  boundaryUsed: false,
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
): WalletSummary => {
  const chainOfAddress = new Map(
    addresses.map((address) => [address.id, address.chain]),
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
      (utxo) => chainOfAddress.get(utxo.addressId) === chain,
    );
    const last = lastAddress(chainAddresses);

    chains[CHAIN_KEYS[chain]] = {
      addresses: chainAddresses.length,
      outputs: chainUtxos.length,
      sats: chainUtxos.reduce((total, utxo) => total + utxo.valueSats, 0),
      walkedTo: last?.index ?? null,
      boundaryUsed: last?.used ?? false,
    };
  }

  return {
    addresses: chains.external.addresses + chains.internal.addresses,
    outputs: chains.external.outputs + chains.internal.outputs,
    sats: chains.external.sats + chains.internal.sats,
    offersDeeper: chains.external.boundaryUsed || chains.internal.boundaryUsed,
    chains,
  };
};

export const readWalletSummaries = async (
  walletIds: readonly string[],
): Promise<Record<string, WalletSummary>> => {
  const entries = await Promise.all(
    walletIds.map(async (walletId) => {
      const [addresses, utxos] = await Promise.all([
        listAddresses(walletId),
        listUtxos(walletId),
      ]);

      return [walletId, summariseWalletChainState(addresses, utxos)] as const;
    }),
  );

  return Object.fromEntries(entries);
};
