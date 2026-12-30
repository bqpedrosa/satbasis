import { sha256 } from "@noble/hashes/sha2.js";
import { base58, hex } from "@scure/base";
import {
  ACCOUNT_TYPE_SCRIPT_TYPES,
  DESCRIPTOR_PREFIXES,
  type DescriptorIntake,
  type DescriptorPrefix,
  type DescriptorValidation,
  SUPPORTED_ACCOUNT_TYPES,
  type SupportedAccountType,
} from "../contract";

const DESCRIPTOR_PREFIX_LENGTH = 4;
const MIN_DESCRIPTOR_LENGTH = 100;
const MAX_DESCRIPTOR_LENGTH = 120;

const SERIALIZED_VERSION_LENGTH = 4;
const EXTENDED_KEY_LENGTH = 78;
const CHECKSUM_LENGTH = 4;
const SERIALIZED_LENGTH = EXTENDED_KEY_LENGTH + CHECKSUM_LENGTH;
const DEPTH_OFFSET = SERIALIZED_VERSION_LENGTH;
const ACCOUNT_LEVEL_DEPTH = 3;
const CHAIN_CODE_OFFSET = 13;

const ALLOWED_PREFIXES: Record<
  SupportedAccountType,
  readonly DescriptorPrefix[]
> = {
  nativeSegwit: ["zpub", "xpub"],
  nestedSegwit: ["ypub", "xpub"],
  legacy: ["xpub"],
};

const isSupportedAccountType = (
  value: DescriptorIntake["accountType"],
): value is SupportedAccountType =>
  SUPPORTED_ACCOUNT_TYPES.some((accountType) => accountType === value);

const readPrefix = (value: string): DescriptorPrefix | null => {
  const candidate = value.slice(0, DESCRIPTOR_PREFIX_LENGTH);

  return candidate in DESCRIPTOR_PREFIXES
    ? (candidate as DescriptorPrefix)
    : null;
};

const malformed = (
  detectedPrefix: DescriptorPrefix | null,
): DescriptorValidation => ({
  valid: false,
  reason: "malformed",
  detectedPrefix,
});

const decode = (value: string): Uint8Array | null => {
  try {
    return base58.decode(value);
  } catch {
    return null;
  }
};

const hasValidChecksum = (payload: Uint8Array): boolean => {
  const body = payload.subarray(0, EXTENDED_KEY_LENGTH);
  const checksum = payload.subarray(EXTENDED_KEY_LENGTH, SERIALIZED_LENGTH);
  const expected = sha256(sha256(body)).subarray(0, CHECKSUM_LENGTH);

  return expected.every((byte, index) => checksum[index] === byte);
};

export const descriptorKeyMaterial = (raw: string): string | null => {
  const payload = decode(raw.trim());

  if (payload?.length !== SERIALIZED_LENGTH) {
    return null;
  }

  return hex.encode(payload.subarray(CHAIN_CODE_OFFSET, EXTENDED_KEY_LENGTH));
};

export const validateDescriptor = (
  raw: string,
  intake: DescriptorIntake,
): DescriptorValidation => {
  const value = raw.trim();
  const detectedPrefix = readPrefix(value);

  if (
    detectedPrefix === null ||
    value.length < MIN_DESCRIPTOR_LENGTH ||
    value.length > MAX_DESCRIPTOR_LENGTH
  ) {
    return malformed(detectedPrefix);
  }

  const payload = decode(value);

  if (payload?.length !== SERIALIZED_LENGTH) {
    return malformed(detectedPrefix);
  }

  if (!hasValidChecksum(payload)) {
    return { valid: false, reason: "checksumMismatch", detectedPrefix };
  }

  if (DESCRIPTOR_PREFIXES[detectedPrefix].network === "testnet") {
    return { valid: false, reason: "wrongNetwork", detectedPrefix };
  }

  if (payload[DEPTH_OFFSET] !== ACCOUNT_LEVEL_DEPTH) {
    return { valid: false, reason: "notAccountLevel", detectedPrefix };
  }

  if (!isSupportedAccountType(intake.accountType)) {
    return { valid: false, reason: "unsupportedAccountType", detectedPrefix };
  }

  if (detectedPrefix === "xpub" && !intake.confirmedPrefix) {
    return { valid: false, reason: "unconfirmedPrefix", detectedPrefix };
  }

  if (!ALLOWED_PREFIXES[intake.accountType].includes(detectedPrefix)) {
    return { valid: false, reason: "prefixMismatch", detectedPrefix };
  }

  return {
    valid: true,
    prefix: detectedPrefix,
    accountType: intake.accountType,
    scriptType: ACCOUNT_TYPE_SCRIPT_TYPES[intake.accountType],
  };
};
