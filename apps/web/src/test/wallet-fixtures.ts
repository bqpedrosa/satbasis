import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
  type SelfTransferOutEvent,
} from "@zk-sats/core";
import { recordAddresses, recordUtxos } from "@/lib/db";

export const BLOCK_HEIGHT = 800_000;
export const BLOCK_TIME = 1_700_000_000_000;
export const OLD_NOW = 1_700_050_000_000;
export const VALUE_SATS = 120_000;

export const makeAddress = (walletId: string): Address => ({
  id: makeAddressId({ walletId, chain: 0, index: 0 }),
  walletId,
  chain: 0,
  index: 0,
  address: `bc1q${walletId}external0`,
  derivationPath: "m/84'/0'/0'/0/0",
  used: false,
});

export const makeUtxo = (
  walletId: string,
  txid: string,
  vout: number,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId, txid, vout }),
  walletId,
  addressId: makeAddressId({ walletId, chain: 0, index: 0 }),
  txid,
  vout,
  valueSats: VALUE_SATS,
  blockHeight: BLOCK_HEIGHT,
  blockTime: BLOCK_TIME,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

export const seedWallet = async (
  walletId: string,
  utxos: readonly ChainStateUtxo[],
): Promise<void> => {
  await recordAddresses([makeAddress(walletId)]);
  await recordUtxos(utxos);
};

export const makeOutflow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "evt_withdrawal_pending",
  type: "selfTransferOut",
  occurredAt: BLOCK_TIME,
  updatedAt: OLD_NOW,
  settlementCurrency: "USD",
  sats: VALUE_SATS,
  feeSats: null,
  description: "Via an on-chain transaction",
  note: null,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "strike_withdrawal_1",
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});
