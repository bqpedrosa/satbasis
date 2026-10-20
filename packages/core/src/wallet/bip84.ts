import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base58, bech32 } from "@scure/base";
import { HDKey } from "@scure/bip32";
import {
  type AccountType,
  type Address,
  SUPPORTED_ACCOUNT_TYPE,
} from "../contract";

const DESCRIPTOR_PREFIX_LENGTH = 4;
const EXTENDED_KEY_LENGTH = 78;
const CHECKSUM_LENGTH = 4;
const SERIALIZED_LENGTH = EXTENDED_KEY_LENGTH + CHECKSUM_LENGTH;

const DEPTH_OFFSET = 4;
const PARENT_FINGERPRINT_OFFSET = 5;
const CHILD_NUMBER_OFFSET = 9;
const CHAIN_CODE_OFFSET = 13;
const PUBLIC_KEY_OFFSET = 45;
const UINT32_LENGTH = 4;

const MAINNET_HRP = "bc";
const WITNESS_VERSION = 0;

const UNSUPPORTED_ACCOUNT_TYPE_MESSAGE =
  "Only a native segwit account descriptor derives addresses";
const UNSUPPORTED_DESCRIPTOR_MESSAGE =
  "Only a mainnet zpub or xpub descriptor derives addresses";
const MALFORMED_DESCRIPTOR_MESSAGE =
  "The descriptor is not a decodable extended public key";

export type WalletChain = Address["chain"];

export type DescriptorAccount = {
  descriptor: string;
  accountType: AccountType;
};

export type AddressPoint = Pick<
  Address,
  "chain" | "index" | "address" | "derivationPath"
>;

export type AccountKey = HDKey;

const isDerivablePrefix = (prefix: string): boolean =>
  prefix === "zpub" || prefix === "xpub";

const decode = (value: string): Uint8Array | null => {
  try {
    return base58.decode(value);
  } catch {
    return null;
  }
};

const readUint32 = (bytes: Uint8Array, offset: number): number =>
  new DataView(
    bytes.buffer,
    bytes.byteOffset + offset,
    UINT32_LENGTH,
  ).getUint32(0);

export const parseAccountKey = (account: DescriptorAccount): AccountKey => {
  if (account.accountType !== SUPPORTED_ACCOUNT_TYPE) {
    throw new Error(UNSUPPORTED_ACCOUNT_TYPE_MESSAGE);
  }

  const prefix = account.descriptor.slice(0, DESCRIPTOR_PREFIX_LENGTH);

  if (!isDerivablePrefix(prefix)) {
    throw new Error(UNSUPPORTED_DESCRIPTOR_MESSAGE);
  }

  const payload = decode(account.descriptor);

  if (payload === null || payload.length !== SERIALIZED_LENGTH) {
    throw new Error(MALFORMED_DESCRIPTOR_MESSAGE);
  }

  return new HDKey({
    depth: payload[DEPTH_OFFSET],
    parentFingerprint: readUint32(payload, PARENT_FINGERPRINT_OFFSET),
    index: readUint32(payload, CHILD_NUMBER_OFFSET),
    chainCode: payload.slice(CHAIN_CODE_OFFSET, PUBLIC_KEY_OFFSET),
    publicKey: payload.slice(PUBLIC_KEY_OFFSET, EXTENDED_KEY_LENGTH),
  });
};

export const addressFromKey = (
  key: AccountKey,
  chain: WalletChain,
  index: number,
): AddressPoint => {
  const node = key.deriveChild(chain).deriveChild(index);
  const hash160 = ripemd160(sha256(node.publicKey as Uint8Array));

  return {
    chain,
    index,
    address: bech32.encode(MAINNET_HRP, [
      WITNESS_VERSION,
      ...bech32.toWords(hash160),
    ]),
    derivationPath: `${chain}/${index}`,
  };
};

export const deriveAddress = (
  account: DescriptorAccount,
  chain: WalletChain,
  index: number,
): AddressPoint => addressFromKey(parseAccountKey(account), chain, index);
