import type { Address } from "../contract";
import type { ChainStateUtxo } from "./row";

export const observeAddress = (
  stored: Address | undefined,
  incoming: Address,
): Address => {
  if (stored === undefined) {
    return incoming;
  }

  return { ...incoming, used: stored.used || incoming.used };
};

export const observeUtxo = (
  stored: ChainStateUtxo | undefined,
  incoming: ChainStateUtxo,
): ChainStateUtxo => {
  if (stored === undefined) {
    return incoming;
  }

  return {
    ...incoming,
    linkedEventId: incoming.linkedEventId ?? stored.linkedEventId,
    spentByTxid: incoming.spentByTxid ?? stored.spentByTxid,
    spentBlockHeight: incoming.spentBlockHeight ?? stored.spentBlockHeight,
    spentBlockTime: incoming.spentBlockTime ?? stored.spentBlockTime,
    spentFeeSats: incoming.spentFeeSats ?? stored.spentFeeSats,
  };
};
