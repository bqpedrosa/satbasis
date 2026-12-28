import {
  type DescriptorIntake,
  type DescriptorValidation,
  validateDescriptor,
} from "@satbasis/core";

const KEY_VERIFICATION_MS = 300;

const MIN_API_KEY_LENGTH = 16;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export type StrikeKeyValidation =
  | { valid: true }
  | { valid: false; reason: "rejected" };

export const validateStrikeKey = async (
  apiKey: string,
): Promise<StrikeKeyValidation> => {
  await delay(KEY_VERIFICATION_MS);

  return apiKey.trim().length >= MIN_API_KEY_LENGTH
    ? { valid: true }
    : { valid: false, reason: "rejected" };
};

export const validateWalletDescriptor = (
  raw: string,
  intake: DescriptorIntake,
): DescriptorValidation => validateDescriptor(raw, intake);
