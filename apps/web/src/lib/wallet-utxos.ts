import type { Address, ChainStateUtxo, WalletChain } from "@satbasis/core";

export type WalletUtxoRow = {
  txid: string;
  vout: number;
  valueSats: number;
  blockTime: number | null;
  chain: WalletChain;
  index: number;
};

const compareUtxos = (left: WalletUtxoRow, right: WalletUtxoRow): number => {
  if (left.blockTime === null && right.blockTime !== null) {
    return -1;
  }

  if (left.blockTime !== null && right.blockTime === null) {
    return 1;
  }

  if (
    left.blockTime !== null &&
    right.blockTime !== null &&
    left.blockTime !== right.blockTime
  ) {
    return right.blockTime - left.blockTime;
  }

  if (left.txid !== right.txid) {
    return left.txid < right.txid ? -1 : 1;
  }

  return left.vout - right.vout;
};

export const deriveWalletUtxos = (
  addresses: readonly Address[],
  utxos: readonly ChainStateUtxo[],
): WalletUtxoRow[] => {
  const addressById = new Map(
    addresses.map((address) => [address.id, address] as const),
  );

  return utxos
    .filter((utxo) => utxo.spentByTxid === null)
    .flatMap((utxo) => {
      const address = addressById.get(utxo.addressId);

      return address === undefined
        ? []
        : [
            {
              txid: utxo.txid,
              vout: utxo.vout,
              valueSats: utxo.valueSats,
              blockTime: utxo.blockTime,
              chain: address.chain,
              index: address.index,
            },
          ];
    })
    .sort(compareUtxos);
};
