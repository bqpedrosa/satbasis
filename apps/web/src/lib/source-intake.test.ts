import { deriveWalletChains } from "@zk-sats/core";
import {
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  DEMO_YPUB_DESCRIPTOR,
} from "@zk-sats/core/fixtures";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { chainStateRepository, listAddresses, listUtxos } from "@/lib/db";
import { server } from "@/mocks";
import {
  scanWalletDescriptor,
  validateStrikeKey,
  validateWalletDescriptor,
} from "./source-intake";

const NATIVE_SEGWIT = {
  accountType: "nativeSegwit",
  confirmedPrefix: false,
} as const;

describe("validateStrikeKey", () => {
  it("accepts a key long enough to be plausible", async () => {
    await expect(
      validateStrikeKey("fake-strike-key-for-tests"),
    ).resolves.toEqual({ valid: true });
  });

  it("rejects a value too short to be a key", async () => {
    await expect(validateStrikeKey("too-short-key")).resolves.toEqual({
      valid: false,
      reason: "rejected",
    });
  });

  it("ignores the whitespace around a paste", async () => {
    await expect(
      validateStrikeKey("  fake-strike-key-for-tests  "),
    ).resolves.toEqual({ valid: true });
  });
});

describe("validateWalletDescriptor", () => {
  it("accepts a native segwit account key", () => {
    expect(
      validateWalletDescriptor(DEMO_WALLET_DESCRIPTOR, NATIVE_SEGWIT),
    ).toMatchObject({
      valid: true,
      prefix: "zpub",
      accountType: "nativeSegwit",
      scriptType: "p2wpkh",
    });
  });

  it("asks for confirmation before reading an xpub as native segwit", () => {
    expect(
      validateWalletDescriptor(DEMO_XPUB_DESCRIPTOR, NATIVE_SEGWIT),
    ).toEqual({
      valid: false,
      reason: "unconfirmedPrefix",
      detectedPrefix: "xpub",
    });
  });

  it("accepts a confirmed xpub, which is how Ledger Live labels a zpub", () => {
    expect(
      validateWalletDescriptor(DEMO_XPUB_DESCRIPTOR, {
        accountType: "nativeSegwit",
        confirmedPrefix: true,
      }),
    ).toMatchObject({ valid: true, prefix: "xpub", scriptType: "p2wpkh" });
  });

  it("rejects a legacy account", () => {
    expect(
      validateWalletDescriptor(DEMO_YPUB_DESCRIPTOR, {
        accountType: "legacy",
        confirmedPrefix: true,
      }),
    ).toEqual({
      valid: false,
      reason: "unsupportedAccountType",
      detectedPrefix: "ypub",
    });
  });
});

const WALLET_ID = "wallet_scan_test";

const EXTERNAL_FIRST = deriveWalletChains({
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
}).external.addresses[0].address;

const TXID = "1111111111111111111111111111111111111111111111111111111111111111";

const answerRelay = (requested: URL[]): void => {
  server.use(
    http.get("*/api/v1/chain/history", ({ request }) => {
      const url = new URL(request.url);
      requested.push(url);
      const address = url.searchParams.get("address");

      return HttpResponse.json({
        success: true,
        data: { transactionCount: address === EXTERNAL_FIRST ? 3 : 0 },
      });
    }),
    http.get("*/api/v1/chain/utxos", ({ request }) => {
      const url = new URL(request.url);
      requested.push(url);

      return HttpResponse.json({
        success: true,
        data:
          url.searchParams.get("address") === EXTERNAL_FIRST
            ? [
                {
                  txid: TXID,
                  vout: 0,
                  value: 54_321,
                  status: {
                    block_height: 800_000,
                    block_hash: "hash",
                    block_time: 1_700_000_000,
                  },
                },
              ]
            : [],
      });
    }),
  );
};

describe("scanWalletDescriptor", () => {
  it("queries one address at a time and persists what the relay answered", async () => {
    const requested: URL[] = [];
    const progress: string[] = [];
    answerRelay(requested);

    const result = await scanWalletDescriptor({
      walletId: WALLET_ID,
      account: {
        descriptor: DEMO_WALLET_DESCRIPTOR,
        accountType: "nativeSegwit",
      },
      repository: chainStateRepository,
      onProgress: (scan) => progress.push(scan.status),
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.scan).toMatchObject({
      status: "complete",
      utxoCount: 1,
      chains: {
        external: {
          scannedAddresses: 20,
          usedAddresses: 1,
          boundaryState: "limitReachedBoundaryUnused",
        },
        internal: {
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
      },
    });
    expect(progress.every((status) => status === "scanning")).toBe(true);
    expect(progress).toHaveLength(40);
    expect(
      requested.every(
        (url) => [...url.searchParams.keys()].join() === "address",
      ),
    ).toBe(true);
    expect(await listAddresses(WALLET_ID)).toHaveLength(40);
    expect(await listUtxos(WALLET_ID)).toEqual([
      expect.objectContaining({
        txid: TXID,
        vout: 0,
        valueSats: 54_321,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        linkedEventId: null,
      }),
    ]);
  });
});
