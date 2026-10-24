import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
  type WalletChain,
  type WalletWalk,
} from "@zk-sats/core";
import type { ChainObservedUtxo } from "./chain-query";

export type ObservedWalletUtxo = {
  walletId: string;
  chain: WalletChain;
  index: number;
  utxo: ChainObservedUtxo;
};

export type ObservedOutpointSpend = {
  txid: string;
  vout: number;
  spentByTxid: string;
  blockHeight: number | null;
  blockTime: number | null;
};

export const outpointKey = (outpoint: { txid: string; vout: number }): string =>
  `${outpoint.txid}:${outpoint.vout}`;

export const makeAddressRows = (
  walletId: string,
  walk: WalletWalk,
): Address[] =>
  [walk.external, walk.internal].flatMap((chainWalk) =>
    chainWalk.addresses.map((address) => ({
      id: makeAddressId({
        walletId,
        chain: address.chain,
        index: address.index,
      }),
      walletId,
      chain: address.chain,
      index: address.index,
      address: address.address,
      derivationPath: address.derivationPath,
      used: address.used,
    })),
  );

export const makeUtxoRows = (
  observations: readonly ObservedWalletUtxo[],
): ChainStateUtxo[] =>
  observations.map(({ walletId, chain, index, utxo }) => ({
    id: makeUtxoId({ walletId, txid: utxo.txid, vout: utxo.vout }),
    walletId,
    addressId: makeAddressId({ walletId, chain, index }),
    txid: utxo.txid,
    vout: utxo.vout,
    valueSats: utxo.valueSats,
    blockHeight: utxo.blockHeight,
    blockTime: utxo.blockTime,
    linkedEventId: null,
    spentByTxid: null,
    spentBlockHeight: null,
    spentBlockTime: null,
    spentFeeSats: null,
  }));

export const mergeObservedSpends = (
  stored: readonly ChainStateUtxo[],
  spends: readonly ObservedOutpointSpend[],
  feesByTxid: ReadonlyMap<string, number>,
): ChainStateUtxo[] => {
  const spendByOutpoint = new Map(
    spends.map((spend) => [outpointKey(spend), spend] as const),
  );

  return stored.map((row) => {
    const spend = spendByOutpoint.get(outpointKey(row));

    if (spend === undefined) {
      return row;
    }

    return {
      ...row,
      spentByTxid: spend.spentByTxid,
      spentBlockHeight: spend.blockHeight,
      spentBlockTime: spend.blockTime,
      spentFeeSats: feesByTxid.get(spend.spentByTxid) ?? null,
    };
  });
};
