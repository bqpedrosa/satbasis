export {
  type AddressPoint,
  type DescriptorAccount,
  deriveAddress,
  type WalletChain,
} from "./bip84";
export { descriptorKeyMaterial, validateDescriptor } from "./descriptor";
export {
  boundaryStateOf,
  type ChainWalk,
  type ChainWalkOptions,
  completedChainWalk,
  DEFAULT_ADDRESS_LIMIT,
  type DerivedAddress,
  deriveChain,
  deriveWalletChains,
  EXTENSION_BATCH_SIZE,
  type GapWalkSeed,
  type GapWalkState,
  initialGapWalk,
  observeGapWalk,
  type StoredGapState,
  storedGapState,
  UNUSED_ADDRESS_GAP,
  type WalletWalk,
  type WalletWalkOptions,
} from "./walk";
