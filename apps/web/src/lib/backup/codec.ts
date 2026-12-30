import { z } from "zod";
import { type BackupPayload, backupPayloadSchema } from "./payload";

export const BACKUP_FORMAT_VERSION = 7;
export const SUPPORTED_BACKUP_VERSIONS = [1, 2, 3, 4, 5, 6, 7] as const;
export const BACKUP_KDF_ID = "PBKDF2-HMAC-SHA256";
export const BACKUP_KDF_ITERATIONS = 600_000;

const MAX_KDF_ITERATIONS = 2_000_000;
const HEADER_LENGTH_BYTES = 4;
const SALT_BYTES = 16;
const IV_BYTES = 12;

const decoder = new TextDecoder();
const encoder = new TextEncoder();

export type BackupBytes = Uint8Array<ArrayBuffer>;

export class InsecureContextError extends Error {
  constructor() {
    super("backup encryption requires a secure context");
    this.name = "InsecureContextError";
  }
}

const assertWebCrypto = (): void => {
  if (!globalThis.crypto?.subtle) {
    throw new InsecureContextError();
  }
};

const copyBytes = (source: Uint8Array): BackupBytes => {
  const copy = new Uint8Array(source.length);

  copy.set(source);

  return copy;
};

const encodeBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes));

const decodeBase64 = (value: string): BackupBytes => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

const base64SchemaOfDecodedBytes = (length: number) =>
  z.string().refine((value) => {
    try {
      return decodeBase64(value).length === length;
    } catch {
      return false;
    }
  });

const backupHeaderSchema = z.object({
  version: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
  ]),
  kdf: z.object({
    id: z.literal(BACKUP_KDF_ID),
    iterations: z.number().int().positive().max(MAX_KDF_ITERATIONS),
  }),
  salt: base64SchemaOfDecodedBytes(SALT_BYTES),
  iv: base64SchemaOfDecodedBytes(IV_BYTES),
  exportedAt: z.number().int(),
});

const backupVersionSchema = z.object({ version: z.number().int() });

type BackupHeader = z.infer<typeof backupHeaderSchema>;

type EncryptBackupOptions = {
  iterations?: number;
  now?: number;
};

const randomBytes = (length: number): BackupBytes =>
  crypto.getRandomValues(new Uint8Array(length));

const readHeaderBytes = (bytes: Uint8Array): BackupBytes => {
  if (bytes.length < HEADER_LENGTH_BYTES) {
    throw new Error("backup file is too short to carry a header");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(0, false);
  const end = HEADER_LENGTH_BYTES + length;

  if (length === 0 || end > bytes.length) {
    throw new Error("backup header length is invalid");
  }

  return copyBytes(bytes.subarray(HEADER_LENGTH_BYTES, end));
};

const frameHeader = (headerBytes: Uint8Array): BackupBytes => {
  const frame = new Uint8Array(HEADER_LENGTH_BYTES + headerBytes.length);

  new DataView(frame.buffer).setUint32(0, headerBytes.length, false);
  frame.set(headerBytes, HEADER_LENGTH_BYTES);

  return frame;
};

const concatBytes = (left: Uint8Array, right: Uint8Array): BackupBytes => {
  const combined = new Uint8Array(left.length + right.length);

  combined.set(left, 0);
  combined.set(right, left.length);

  return combined;
};

const deriveKey = async (
  passphrase: string,
  salt: BackupBytes,
  iterations: number,
): Promise<CryptoKey> => {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

export const readBackupVersion = (bytes: Uint8Array): number => {
  const headerBytes = readHeaderBytes(bytes);
  const parsed = backupVersionSchema.safeParse(
    JSON.parse(decoder.decode(headerBytes)),
  );

  if (!parsed.success) {
    throw new Error("backup header carries no format version");
  }

  return parsed.data.version;
};

export const readBackupHeader = (bytes: Uint8Array): BackupHeader => {
  const headerBytes = readHeaderBytes(bytes);
  const parsed = backupHeaderSchema.safeParse(
    JSON.parse(decoder.decode(headerBytes)),
  );

  if (!parsed.success) {
    throw new Error("backup header is not a supported version");
  }

  return parsed.data;
};

export const encryptBackup = async (
  payload: BackupPayload,
  passphrase: string,
  options: EncryptBackupOptions = {},
): Promise<BackupBytes> => {
  assertWebCrypto();
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const header: BackupHeader = {
    version: BACKUP_FORMAT_VERSION,
    kdf: {
      id: BACKUP_KDF_ID,
      iterations: options.iterations ?? BACKUP_KDF_ITERATIONS,
    },
    salt: encodeBase64(salt),
    iv: encodeBase64(iv),
    exportedAt: options.now ?? Date.now(),
  };
  const headerBytes = encoder.encode(JSON.stringify(header));
  const key = await deriveKey(passphrase, salt, header.kdf.iterations);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: headerBytes },
      key,
      encoder.encode(JSON.stringify(payload)),
    ),
  );

  return concatBytes(frameHeader(headerBytes), ciphertext);
};

export const decryptBackup = async (
  bytes: Uint8Array,
  passphrase: string,
): Promise<BackupPayload> => {
  assertWebCrypto();
  const headerBytes = readHeaderBytes(bytes);
  const header = readBackupHeader(bytes);
  const key = await deriveKey(
    passphrase,
    decodeBase64(header.salt),
    header.kdf.iterations,
  );
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decodeBase64(header.iv),
      additionalData: headerBytes,
    },
    key,
    copyBytes(bytes.subarray(HEADER_LENGTH_BYTES + headerBytes.length)),
  );

  return backupPayloadSchema.parse(JSON.parse(decoder.decode(plaintext)));
};
