import type { Address, WalletCoverage } from "../contract";
import type { ChainStateUtxo } from "./row";

export type ChainStateRepository = {
  recordAddresses: (addresses: readonly Address[]) => Promise<void>;
  recordUtxos: (utxos: readonly ChainStateUtxo[]) => Promise<void>;
  recordCoverage: (coverage: readonly WalletCoverage[]) => Promise<void>;
  listAddresses: (walletId: string) => Promise<readonly Address[]>;
  listUtxos: (walletId: string) => Promise<readonly ChainStateUtxo[]>;
  listCoverage: (walletId: string) => Promise<readonly WalletCoverage[]>;
  findAddressesByAddress: (address: string) => Promise<readonly Address[]>;
  findUtxosByLinkedEvent: (
    eventId: string,
  ) => Promise<readonly ChainStateUtxo[]>;
  removeWalletChainState: (walletId: string) => Promise<void>;
  clear: () => Promise<void>;
};
