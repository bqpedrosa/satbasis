import type {
  ChainScan,
  CsvImportReport,
  Source,
  WalletScan,
} from "../contract";

const DAY_MS = 86_400_000;
const DEMO_NOW = Date.UTC(2024, 1, 29, 10, 15);

export const DEMO_WALLET_DESCRIPTOR =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";

export const DEMO_XPUB_DESCRIPTOR =
  "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V";

export const DEMO_YPUB_DESCRIPTOR =
  "ypub6XR9pJPUsVBFKweLeV85HtwdxjjmKEuUr6djm9mNdkh47X7ASsD6byaXFotRAKByFoWgSzCuoTjaYdrv2yoJroLAPtBuHFjVm5vNmhyNehE";

export const DEMO_BIP44_XPUB_DESCRIPTOR =
  "xpub6BosfCnifzxcFwrSzQiqu2DBVTshkCXacvNsWGYJVVhhawA7d4R5WSWGFNbi8Aw6ZRc1brxMyWMzG3DSSSSoekkudhUd9yLb6qx39T9nMdj";

export const DEMO_BIP49_YPUB_DESCRIPTOR =
  "ypub6Ww3ibxVfGzLrAH1PNcjyAWenMTbbAosGNB6VvmSEgytSER9azLDWCxoJwW7Ke7icmizBMXrzBx9979FfaHxHcrArf3zbeJJJUZPf663zsP";

export const DEMO_BIP86_XPUB_DESCRIPTOR =
  "xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ";

export const DEMO_VPUB_DESCRIPTOR =
  "vpub5YvMuJNjRSYon44z9QmCfdf8SqJRVNvz6m55Qy5iVjZQxDfUgtiQjnc7CC1fAbED2tAGCZRERUfvtn2DstZGU6HMns6dXXH2wujSc2wfi2x";

export const DEMO_NON_ACCOUNT_DESCRIPTOR =
  "zpub6kc1YcWLPFhjbvx4NsXQZak7k39P9gZdZWmkQy3FzwzDst5xafrdrzVs2J2UwQdVqML3HFvLV1TwPW1Z9bvSUnhy2GQYnAfNZcyg1DeYset";

export const DEMO_SECOND_ACCOUNT_DESCRIPTOR =
  "zpub6rFR7y4Q2AijF6Gk1bofHLs1d66hKFamhXWdWBup1Em25wfabZqkDqvaieV63fDQFaYmaatCG7jVNUpUiM2hAMo6SAVHcrUpSnHDpNzucB7";

export const DEMO_CORRUPTED_DESCRIPTOR =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYt";

export const DEMO_TRUNCATED_DESCRIPTOR = DEMO_WALLET_DESCRIPTOR.slice(0, 40);

const makeChainScan = (overrides: Partial<ChainScan> = {}): ChainScan => ({
  gapLimit: 20,
  scannedAddresses: 20,
  usedAddresses: 12,
  boundaryState: "complete",
  ...overrides,
});

export const makeDemoWalletScan = (
  overrides: Partial<WalletScan> = {},
): WalletScan => ({
  status: "complete",
  utxoCount: 4,
  chains: {
    external: makeChainScan(),
    internal: makeChainScan({
      usedAddresses: 20,
      boundaryState: "limitReachedBoundaryUsed",
    }),
  },
  ...overrides,
});

type SourceSeed = Omit<Source, "createdAt" | "updatedAt">;

const seedSource = (source: SourceSeed): Source => ({
  ...source,
  createdAt: DEMO_NOW - 90 * DAY_MS,
  updatedAt: source.lastSyncedAt ?? DEMO_NOW - 90 * DAY_MS,
});

export const makeDemoSource = (overrides: Partial<Source> = {}): Source =>
  seedSource({
    id: "src_strike",
    kind: "strike",
    label: "Strike",
    status: "active",
    lastSyncedAt: DEMO_NOW - 3_600_000,
    lastError: null,
    ...overrides,
  });

export const makeDemoSources = (): Source[] => [
  makeDemoSource(),
  makeDemoSource({
    id: "src_cold",
    kind: "wallet",
    label: "Cold storage",
    lastSyncedAt: DEMO_NOW - 2 * DAY_MS,
  }),
  makeDemoSource({
    id: "src_passport",
    kind: "wallet",
    label: "Passport",
    status: "error",
    lastSyncedAt: DEMO_NOW - 4 * DAY_MS,
    lastError: "The node dropped the connection after 40 addresses.",
  }),
];

export const makeDemoCsvImportReport = (
  overrides: Partial<CsvImportReport> = {},
): CsvImportReport => ({
  fileName: "strike-transactions-2024-h1.csv",
  imported: 412,
  updated: 8,
  skipped: 3,
  duplicated: 1,
  unrecognisedRows: [
    { line: 57, raw: "2024-02-11,,buy,0.0012", reason: "missingAmount" },
    { line: 118, raw: "11/02/2024,1234,btc,120000", reason: "invalidDate" },
  ],
  ...overrides,
});
