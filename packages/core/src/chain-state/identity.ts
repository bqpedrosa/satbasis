import type { Address, WalletCoverage } from "../contract";
import type { ChainStateUtxo } from "./row";

export const makeAddressId = (
  row: Pick<Address, "walletId" | "chain" | "index">,
): string => `${row.walletId}:${row.chain}:${row.index}`;

export const makeCoverageId = (
  row: Pick<WalletCoverage, "walletId" | "chain">,
): string => `${row.walletId}:${row.chain}`;

export const makeUtxoId = (
  row: Pick<ChainStateUtxo, "walletId" | "txid" | "vout">,
): string => `${row.walletId}:${row.txid}:${row.vout}`;
