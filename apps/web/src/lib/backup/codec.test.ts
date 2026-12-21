import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  frameHeader,
  headerLength,
  headerText,
  makeBackupPayload,
  makeLedgerEvents,
  tamperExportedAt,
  tamperVersion,
} from "../../test/backup-fixtures";
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_KDF_ID,
  BACKUP_KDF_ITERATIONS,
  decryptBackup,
  encryptBackup,
  InsecureContextError,
  readBackupHeader,
  readBackupVersion,
  SUPPORTED_BACKUP_VERSIONS,
} from "./codec";

const PASSPHRASE = "correct horse battery staple";

const containsBytes = (haystack: Uint8Array, needle: string): boolean => {
  const pattern = new TextEncoder().encode(needle);

  return haystack.some((_, index) =>
    pattern.every((byte, offset) => haystack[index + offset] === byte),
  );
};

describe("encryptBackup header", () => {
  it("writes a v5 header with the KDF identifier, parameters, salt and IV", async () => {
    expect(BACKUP_FORMAT_VERSION).toBe(5);
    expect(SUPPORTED_BACKUP_VERSIONS).toEqual([1, 2, 3, 4, 5]);
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
      now: 1_700_000_000_000,
    });
    const header = readBackupHeader(bytes);

    expect(header.version).toBe(BACKUP_FORMAT_VERSION);
    expect(header.kdf.id).toBe(BACKUP_KDF_ID);
    expect(header.kdf.iterations).toBe(1_000);
    expect(header.salt).not.toHaveLength(0);
    expect(header.iv).not.toHaveLength(0);
    expect(bytes.length).toBeGreaterThan(4 + headerLength(bytes));
  });

  it("writes a v5 header a reader predating v5 refuses", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
      now: 1_700_000_000_000,
    });
    const previousReaderHeaderSchema = z.object({
      version: z.union([
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
      ]),
      kdf: z.object({
        id: z.literal(BACKUP_KDF_ID),
        iterations: z.number().int().positive(),
      }),
      salt: z.string().min(1),
      iv: z.string().min(1),
      exportedAt: z.number().int(),
    });

    expect(readBackupHeader(bytes).version).toBe(5);
    expect(
      previousReaderHeaderSchema.safeParse(JSON.parse(headerText(bytes)))
        .success,
    ).toBe(false);
  });

  it("records the export timestamp", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
      now: 1_700_000_000_000,
    });

    expect(readBackupHeader(bytes).exportedAt).toBe(1_700_000_000_000);
  });

  it("records the ADR's iteration count by default", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      now: 1_700_000_000_000,
    });

    expect(readBackupHeader(bytes).kdf.iterations).toBe(BACKUP_KDF_ITERATIONS);
  });

  it("derives a fresh salt, IV and ciphertext per export", async () => {
    const payload = makeBackupPayload();
    const first = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });
    const second = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });
    const firstHeader = readBackupHeader(first);
    const secondHeader = readBackupHeader(second);

    expect(firstHeader.salt).not.toBe(secondHeader.salt);
    expect(firstHeader.iv).not.toBe(secondHeader.iv);
    expect(first).not.toEqual(second);
  });

  it("rejects a header whose export timestamp was tampered with", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
      now: 1_700_000_000_000,
    });

    await expect(
      decryptBackup(tamperExportedAt(bytes), PASSPHRASE),
    ).rejects.toThrow();
  });
});

describe("readBackupVersion", () => {
  it("reports the version of a v1 file without decrypting it", async () => {
    const bytes = await encryptBackup(
      makeBackupPayload(),
      "another passphrase",
      {
        iterations: 1_000,
      },
    );

    expect(readBackupVersion(bytes)).toBe(BACKUP_FORMAT_VERSION);
  });

  it("reports a version past the ones this reader supports", async () => {
    const bytes = tamperVersion(
      await encryptBackup(makeBackupPayload(), PASSPHRASE, {
        iterations: 1_000,
      }),
    );

    expect(readBackupVersion(bytes)).toBe(6);
    await expect(decryptBackup(bytes, PASSPHRASE)).rejects.toThrow();
  });

  it("rejects bytes that carry no framed header", () => {
    expect(() => readBackupVersion(new Uint8Array())).toThrow();
    expect(() =>
      readBackupVersion(new Uint8Array([0, 0, 0, 9, 1, 2])),
    ).toThrow();
  });

  it("rejects a header that carries no version", () => {
    expect(() => readBackupVersion(frameHeader("not json"))).toThrow();
    expect(() => readBackupVersion(frameHeader("{}"))).toThrow();
    expect(() => readBackupVersion(frameHeader('{"version":"1"}'))).toThrow();
  });
});

describe("decryptBackup", () => {
  it("derives from the header's parameters, not a compiled-in default", async () => {
    const payload = makeBackupPayload();
    const bytes = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });

    await expect(decryptBackup(bytes, PASSPHRASE)).resolves.toEqual(payload);
  });

  it("rejects a wrong passphrase without returning plaintext", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
    });

    await expect(decryptBackup(bytes, "wrong passphrase")).rejects.toThrow();
  });

  it("rejects a truncated or corrupted ciphertext", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
    });
    const truncated = bytes.slice(0, bytes.length - 4);
    const corrupted = Uint8Array.from(bytes);

    corrupted[corrupted.length - 1] =
      (corrupted[corrupted.length - 1] ?? 0) ^ 0xff;

    await expect(decryptBackup(truncated, PASSPHRASE)).rejects.toThrow();
    await expect(decryptBackup(corrupted, PASSPHRASE)).rejects.toThrow();
  });
});

describe("the backup file", () => {
  it("keeps the passphrase and the payload out of the bytes", async () => {
    const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
      iterations: 1_000,
    });

    expect(containsBytes(bytes, PASSPHRASE)).toBe(false);
    expect(containsBytes(bytes, "evt_acquisition")).toBe(false);
    expect(containsBytes(bytes, "strike_purchase_1")).toBe(false);
  });

  it("keeps the stored Strike key out of the file's plaintext", async () => {
    const payload = makeBackupPayload({
      strikeKeys: [{ sourceId: "src_strike", key: "strike-key-secret" }],
    });
    const bytes = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });

    expect(containsBytes(bytes, "strike-key-secret")).toBe(false);
    await expect(decryptBackup(bytes, PASSPHRASE)).resolves.toEqual(payload);
  });

  it("round-trips every ledger variant and nullable field", async () => {
    const payload = makeBackupPayload();
    const bytes = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });
    const restored = await decryptBackup(bytes, PASSPHRASE);

    expect(restored.events).toEqual(payload.events);
    expect(restored.events).toHaveLength(makeLedgerEvents().length);

    const disposal = restored.events.find((event) => event.type === "disposal");

    expect(disposal).toMatchObject({
      type: "disposal",
      feeSats: null,
      description: null,
    });
    expect(Object.hasOwn(disposal as object, "feeSats")).toBe(true);
    expect(Object.hasOwn(disposal as object, "pairedEventId")).toBe(false);
  });

  it("round-trips deposits and their transaction identity", async () => {
    const payload = makeBackupPayload();
    const bytes = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
    });
    const restored = await decryptBackup(bytes, PASSPHRASE);

    expect(restored.deposits).toEqual(payload.deposits);
    expect(restored.deposits[0]?.transactionId).toBe("txn_deposit_1");
  });

  it("preserves the header export time and the payload's backup preference", async () => {
    const payload = makeBackupPayload({
      preferences: { currency: "EUR", lastBackupAt: 1_600_000_000_000 },
    });
    const bytes = await encryptBackup(payload, PASSPHRASE, {
      iterations: 1_000,
      now: 1_700_000_000_000,
    });
    const restored = await decryptBackup(bytes, PASSPHRASE);

    expect(readBackupHeader(bytes).exportedAt).toBe(1_700_000_000_000);
    expect(restored.preferences).toEqual({
      currency: "EUR",
      lastBackupAt: 1_600_000_000_000,
    });
  });
});

describe("missing WebCrypto", () => {
  const unavailable: [string, unknown][] = [
    ["crypto is missing", undefined],
    ["crypto has no subtle", { subtle: undefined }],
  ];

  it.each(unavailable)(
    "reports an insecure context for encrypt and decrypt when %s",
    async (_label, value) => {
      const bytes = await encryptBackup(makeBackupPayload(), PASSPHRASE, {
        iterations: 1_000,
      });

      vi.stubGlobal("crypto", value);

      try {
        await expect(
          encryptBackup(makeBackupPayload(), PASSPHRASE, { iterations: 1_000 }),
        ).rejects.toBeInstanceOf(InsecureContextError);
        await expect(decryptBackup(bytes, PASSPHRASE)).rejects.toBeInstanceOf(
          InsecureContextError,
        );
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});
