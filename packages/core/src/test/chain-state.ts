import type { ChainStateUtxo } from "../chain-state";

export const makeUtxo = (
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: "wallet_a:tx1:0",
  walletId: "wallet_a",
  addressId: "wallet_a:0:0",
  txid: "tx1",
  vout: 0,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});
