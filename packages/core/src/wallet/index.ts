export {
  type AddressPoint,
  type DescriptorAccount,
  deriveAddress,
  type WalletChain,
} from "./bip84";
export { descriptorKeyMaterial, validateDescriptor } from "./descriptor";
export {
  boundaryStateOf,
  CHAIN_BOUNDARY_STATES,
  type ChainBoundaryState,
  type ChainWalk,
  type ChainWalkOptions,
  completedChainWalk,
  DEEPER_ADDRESS_LIMIT,
  DEFAULT_ADDRESS_LIMIT,
  type DerivedAddress,
  deriveChain,
  deriveWalletChains,
  type GapWalkState,
  initialGapWalk,
  observeGapWalk,
  UNUSED_ADDRESS_GAP,
  type WalletWalk,
  type WalletWalkOptions,
} from "./walk";
