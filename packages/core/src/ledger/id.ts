import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { SourceKind } from "../contract";

const EVENT_ID_LENGTH = 32;

export const makeLedgerEventId = (
  sourceKind: SourceKind,
  externalId: string,
): string =>
  bytesToHex(sha256(utf8ToBytes(`${sourceKind}:${externalId}`))).slice(
    0,
    EVENT_ID_LENGTH,
  );
