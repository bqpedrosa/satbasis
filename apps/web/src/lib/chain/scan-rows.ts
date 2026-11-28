import {
  type Address,
  type ChainStateUtxo,
  type ChainWalk,
  makeAddressId,
  makeUtxoId,
  type WalletChain,
  type WalletWalk,
} from "@zk-sats/core";
import type { ChainHistoryTransaction, ChainObservedUtxo } from "./chain-query";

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

type ObservedHistoryOutput = {
  txid: string;
  vout: number;
  valueSats: number;
  address: string | null;
  blockHeight: number | null;
  blockTime: number | null;
};

type ObservedHistorySpend = {
  spentByTxid: string;
  blockHeight: number | null;
  blockTime: number | null;
};

export type ObservedHistory = {
  outputs: Map<string, ObservedHistoryOutput>;
  spends: Map<string, ObservedHistorySpend>;
};

export const outpointKey = (outpoint: { txid: string; vout: number }): string =>
  `${outpoint.txid}:${outpoint.vout}`;

export const emptyHistory = (): ObservedHistory => ({
  outputs: new Map(),
  spends: new Map(),
});

export const foldHistoryPage = (
  history: ObservedHistory,
  page: readonly ChainHistoryTransaction[],
): ObservedHistory => {
  for (const transaction of page) {
    for (const output of transaction.vout) {
      history.outputs.set(`${transaction.txid}:${output.n}`, {
        txid: transaction.txid,
        vout: output.n,
        valueSats: output.valueSats,
        address: output.address,
        blockHeight: transaction.blockHeight,
        blockTime: transaction.blockTime,
      });
    }

    for (const input of transaction.vin) {
      if (input.txid === null || input.vout === null) {
        continue;
      }

      history.spends.set(outpointKey(input), {
        spentByTxid: transaction.txid,
        blockHeight: transaction.blockHeight,
        blockTime: transaction.blockTime,
      });
    }
  }

  return history;
};

export const historyOutpoints = (history: ObservedHistory): Set<string> =>
  new Set(history.outputs.keys());

export const makeChainAddressRows = (
  walletId: string,
  chainWalk: ChainWalk,
): Address[] =>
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
  }));

export const makeAddressRows = (
  walletId: string,
  walk: WalletWalk,
): Address[] =>
  [walk.external, walk.internal].flatMap((chainWalk) =>
    makeChainAddressRows(walletId, chainWalk),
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

const byVoutThenTxid = (
  left: ObservedHistoryOutput,
  right: ObservedHistoryOutput,
): number =>
  left.vout - right.vout ||
  (left.txid < right.txid ? -1 : left.txid > right.txid ? 1 : 0);

export const makeHistoryRows = (
  walletId: string,
  addresses: readonly Address[],
  history: ObservedHistory,
): ChainStateUtxo[] => {
  const byAddress = new Map<string, ObservedHistoryOutput[]>();

  for (const output of history.outputs.values()) {
    if (output.address === null) {
      continue;
    }

    const outputs = byAddress.get(output.address) ?? [];
    outputs.push(output);
    byAddress.set(output.address, outputs);
  }

  const rows: ChainStateUtxo[] = [];

  for (const address of addresses) {
    for (const output of (byAddress.get(address.address) ?? []).sort(
      byVoutThenTxid,
    )) {
      const spend = history.spends.get(outpointKey(output));

      rows.push({
        id: makeUtxoId({ walletId, txid: output.txid, vout: output.vout }),
        walletId,
        addressId: makeAddressId({
          walletId,
          chain: address.chain,
          index: address.index,
        }),
        txid: output.txid,
        vout: output.vout,
        valueSats: output.valueSats,
        blockHeight: output.blockHeight,
        blockTime: output.blockTime,
        linkedEventId: null,
        spentByTxid: spend?.spentByTxid ?? null,
        spentBlockHeight: spend?.blockHeight ?? null,
        spentBlockTime: spend?.blockTime ?? null,
        spentFeeSats: null,
      });
    }
  }

  return rows;
};

export const applySpends = (
  rows: readonly ChainStateUtxo[],
  spends: readonly ObservedOutpointSpend[],
): ChainStateUtxo[] => {
  const spendByOutpoint = new Map(
    spends.map((spend) => [outpointKey(spend), spend] as const),
  );

  return rows.map((row) => {
    const spend = spendByOutpoint.get(outpointKey(row));

    return spend === undefined
      ? row
      : {
          ...row,
          spentByTxid: spend.spentByTxid,
          spentBlockHeight: spend.blockHeight,
          spentBlockTime: spend.blockTime,
        };
  });
};

export const applyFees = (
  rows: readonly ChainStateUtxo[],
  feesByTxid: ReadonlyMap<string, number>,
): ChainStateUtxo[] =>
  rows.map((row) => {
    if (row.spentByTxid === null || row.spentFeeSats != null) {
      return row;
    }

    const fee = feesByTxid.get(row.spentByTxid);

    return fee === undefined ? row : { ...row, spentFeeSats: fee };
  });
