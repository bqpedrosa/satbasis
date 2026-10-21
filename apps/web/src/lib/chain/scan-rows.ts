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
  }));
