import { schnorr, secp256k1 } from "@noble/curves/secp256k1.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base58, bech32, bech32m } from "@scure/base";
import { HDKey } from "@scure/bip32";
import {
  ACCOUNT_TYPE_ALLOWED_PREFIXES,
  ACCOUNT_TYPE_SCRIPT_TYPES,
  type AccountType,
  type Address,
  type DescriptorPrefix,
  type ScriptType,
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
const TAPROOT_WITNESS_VERSION = 1;
const TAPROOT_TWEAK_TAG = "TapTweak";
const P2PKH_VERSION = 0x00;
const P2SH_VERSION = 0x05;
const HASH160_LENGTH = 20;
const CHECKSUM_LENGTH_BYTES = 4;
const WITNESS_PROGRAM_PREFIX = [0x00, 0x14] as const;

const UNSUPPORTED_DESCRIPTOR_MESSAGE =
  "Only a mainnet zpub, ypub or xpub descriptor derives addresses";
const PREFIX_MISMATCH_MESSAGE =
  "The descriptor does not match the declared account type";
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

const isMainnetPrefix = (prefix: string): prefix is DescriptorPrefix =>
  prefix === "zpub" || prefix === "ypub" || prefix === "xpub";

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
  const prefix = account.descriptor.slice(0, DESCRIPTOR_PREFIX_LENGTH);

  if (!isMainnetPrefix(prefix)) {
    throw new Error(UNSUPPORTED_DESCRIPTOR_MESSAGE);
  }

  const payload = decode(account.descriptor);

  if (payload === null || payload.length !== SERIALIZED_LENGTH) {
    throw new Error(MALFORMED_DESCRIPTOR_MESSAGE);
  }

  if (!ACCOUNT_TYPE_ALLOWED_PREFIXES[account.accountType].includes(prefix)) {
    throw new Error(PREFIX_MISMATCH_MESSAGE);
  }

  return new HDKey({
    depth: payload[DEPTH_OFFSET],
    parentFingerprint: readUint32(payload, PARENT_FINGERPRINT_OFFSET),
    index: readUint32(payload, CHILD_NUMBER_OFFSET),
    chainCode: payload.slice(CHAIN_CODE_OFFSET, PUBLIC_KEY_OFFSET),
    publicKey: payload.slice(PUBLIC_KEY_OFFSET, EXTENDED_KEY_LENGTH),
  });
};

const base58Check = (body: Uint8Array): string => {
  const checksum = sha256(sha256(body)).subarray(0, CHECKSUM_LENGTH_BYTES);
  const payload = new Uint8Array(body.length + CHECKSUM_LENGTH_BYTES);

  payload.set(body);
  payload.set(checksum, body.length);

  return base58.encode(payload);
};

const bytesToBigInt = (bytes: Uint8Array): bigint => {
  let value = BigInt(0);

  for (const byte of bytes) {
    value = (value << BigInt(8)) | BigInt(byte);
  }

  return value;
};

const taprootOutputKey = (publicKey: Uint8Array): Uint8Array => {
  const point = secp256k1.Point.fromBytes(publicKey);
  const internalKey = schnorr.utils.pointToBytes(point);
  const lift = schnorr.utils.lift_x(bytesToBigInt(internalKey));
  const tweak = bytesToBigInt(
    schnorr.utils.taggedHash(TAPROOT_TWEAK_TAG, internalKey),
  );
  const output = lift.add(secp256k1.Point.BASE.multiply(tweak));

  return schnorr.utils.pointToBytes(output);
};

const encodeTaprootAddress = (outputKey: Uint8Array): string =>
  bech32m.encode(MAINNET_HRP, [
    TAPROOT_WITNESS_VERSION,
    ...bech32m.toWords(outputKey),
  ]);

const encodeAddress = (scriptType: ScriptType, hash160: Uint8Array): string => {
  if (scriptType === "p2wpkh") {
    return bech32.encode(MAINNET_HRP, [
      WITNESS_VERSION,
      ...bech32.toWords(hash160),
    ]);
  }

  if (scriptType === "p2pkh") {
    const body = new Uint8Array(1 + HASH160_LENGTH);

    body[0] = P2PKH_VERSION;
    body.set(hash160, 1);

    return base58Check(body);
  }

  const redeemScript = new Uint8Array(
    WITNESS_PROGRAM_PREFIX.length + HASH160_LENGTH,
  );

  redeemScript.set(WITNESS_PROGRAM_PREFIX);
  redeemScript.set(hash160, WITNESS_PROGRAM_PREFIX.length);
  const body = new Uint8Array(1 + HASH160_LENGTH);

  body[0] = P2SH_VERSION;
  body.set(ripemd160(sha256(redeemScript)), 1);

  return base58Check(body);
};

export const addressFromKey = (
  key: AccountKey,
  accountType: AccountType,
  chain: WalletChain,
  index: number,
): AddressPoint => {
  const node = key.deriveChild(chain).deriveChild(index);
  const scriptType = ACCOUNT_TYPE_SCRIPT_TYPES[accountType];
  const publicKey = node.publicKey as Uint8Array;
  const address =
    scriptType === "p2tr"
      ? encodeTaprootAddress(taprootOutputKey(publicKey))
      : encodeAddress(scriptType, ripemd160(sha256(publicKey)));

  return {
    chain,
    index,
    address,
    derivationPath: `${chain}/${index}`,
  };
};

export const deriveAddress = (
  account: DescriptorAccount,
  chain: WalletChain,
  index: number,
): AddressPoint =>
  addressFromKey(parseAccountKey(account), account.accountType, chain, index);
