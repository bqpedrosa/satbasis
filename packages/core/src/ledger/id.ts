import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const EVENT_ID_LENGTH = 32;

export const LEDGER_EVENT_ID_NAMESPACE = {
  strikeCsv: "strike-csv",
  coinbaseCsv: "coinbase-csv",
  wallet: "wallet",
  walletSpend: "wallet-spend",
  transferGroup: "transfer-group",
} as const;

export type LedgerEventIdNamespace =
  (typeof LEDGER_EVENT_ID_NAMESPACE)[keyof typeof LEDGER_EVENT_ID_NAMESPACE];

export const makeLedgerEventId = (
  namespace: LedgerEventIdNamespace,
  externalId: string,
): string =>
  bytesToHex(sha256(utf8ToBytes(`${namespace}:${externalId}`))).slice(
    0,
    EVENT_ID_LENGTH,
  );
