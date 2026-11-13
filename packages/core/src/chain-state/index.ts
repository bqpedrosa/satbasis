import type { Address } from "../contract";
import type { ChainStateUtxo } from "./row";

export type ChainStateRepository = {
  recordAddresses: (addresses: readonly Address[]) => Promise<void>;
  recordUtxos: (utxos: readonly ChainStateUtxo[]) => Promise<void>;
  listAddresses: (walletId: string) => Promise<readonly Address[]>;
  listUtxos: (walletId: string) => Promise<readonly ChainStateUtxo[]>;
  findAddressesByAddress: (address: string) => Promise<readonly Address[]>;
  findUtxosByLinkedEvent: (
    eventId: string,
  ) => Promise<readonly ChainStateUtxo[]>;
  removeWalletChainState: (walletId: string) => Promise<void>;
  clear: () => Promise<void>;
};

export { makeAddressId, makeUtxoId } from "./identity";
export { observeAddress, observeUtxo } from "./observe";
export {
  isReDecidableReceipt,
  type ProduceUnpairedOutflowDecisionsOptions,
  type ProduceWalletOutputDecisionsOptions,
  type ProduceWalletPassDecisionsOptions,
  type ProduceWalletSpendOutflowsOptions,
  produceUnpairedOutflowDecisions,
  produceWalletOutputDecisions,
  produceWalletPassDecisions,
  produceWalletSpendOutflows,
  redecideReceiptForGroup,
  type WalletEvidence,
  type WalletOutputDecision,
  type WalletOutputDecisionAction,
  type WalletPassDecisions,
} from "./produce";
export { type ChainStateUtxo, chainStateUtxoSchema } from "./row";
export {
  deriveUnderivedSpends,
  deriveWalletSpendFigure,
  isWalletSpendOutflow,
  type UnderivedSpend,
  type WalletSpendFigure,
  type WalletSpendShape,
} from "./wallet-spend";
