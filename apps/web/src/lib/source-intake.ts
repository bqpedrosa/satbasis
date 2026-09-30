import {
  type CsvImportReport,
  type DescriptorIntake,
  type DescriptorValidation,
  validateDescriptor,
  type WalletScan,
} from "@zk-sats/core";
import {
  makeDemoCsvImportReport,
  makeDemoWalletScan,
} from "@zk-sats/core/fixtures";

const KEY_VERIFICATION_MS = 300;
const CSV_IMPORT_MS = 400;
const SCAN_STEP_MS = 150;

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

export const importStrikeCsv = async (
  fileNames: readonly string[],
): Promise<CsvImportReport[]> => {
  await delay(CSV_IMPORT_MS);

  return fileNames.map((fileName, index) => {
    const report = makeDemoCsvImportReport({ fileName });

    return index === 0
      ? report
      : {
          ...report,
          imported: report.imported - index * 31,
          updated: 0,
          skipped: 0,
          duplicated: 0,
          unrecognisedRows: [],
        };
  });
};

export const validateWalletDescriptor = (
  raw: string,
  intake: DescriptorIntake,
): DescriptorValidation => validateDescriptor(raw, intake);

const SCAN_STEPS: WalletScan[] = [
  {
    status: "scanning",
    utxoCount: 0,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 0,
        usedAddresses: 0,
        gapLimitReached: false,
        scanComplete: false,
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 0,
        usedAddresses: 0,
        gapLimitReached: false,
        scanComplete: false,
      },
    },
  },
  {
    status: "scanning",
    utxoCount: 2,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 10,
        usedAddresses: 6,
        gapLimitReached: false,
        scanComplete: false,
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 0,
        usedAddresses: 0,
        gapLimitReached: false,
        scanComplete: false,
      },
    },
  },
  {
    status: "scanning",
    utxoCount: 3,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 12,
        gapLimitReached: false,
        scanComplete: true,
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 20,
        gapLimitReached: true,
        scanComplete: true,
      },
    },
  },
  makeDemoWalletScan(),
];

export const scanWalletDescriptor = async (
  onProgress: (scan: WalletScan) => void = () => {},
): Promise<WalletScan> => {
  for (const step of SCAN_STEPS) {
    await delay(SCAN_STEP_MS);
    onProgress(step);
  }

  return makeDemoWalletScan();
};
