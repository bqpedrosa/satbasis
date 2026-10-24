import type { CsvImportUnrecognisedRow } from "../contract";
import { type LedgerEventIdNamespace, makeLedgerEventId } from "../ledger";

const DECIMAL_PATTERN = /^([+-]?)(\d+)(?:\.(\d*))?$/;

export type CsvRow = {
  line: number;
  cells: readonly string[];
  raw: string;
};

export type MinorParse =
  | { status: "ok"; value: number }
  | { status: "empty" }
  | { status: "invalid" };

export type MinorResult =
  | { ok: true; value: number }
  | { ok: false; reason: "missingAmount" | "invalidAmount" };

export const parseDecimal = (raw: string, decimals: number): number | null => {
  const match = DECIMAL_PATTERN.exec(raw.trim());

  if (match === null) {
    return null;
  }

  const [, sign, whole, fraction = ""] = match;

  if (fraction.length > decimals) {
    return null;
  }

  const magnitude = Number(`${whole}${fraction.padEnd(decimals, "0")}`);

  if (!Number.isSafeInteger(magnitude)) {
    return null;
  }

  return sign === "-" ? -magnitude : magnitude;
};

export const parseMinor = (raw: string, decimals: number): MinorParse => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return { status: "empty" };
  }

  const value = parseDecimal(trimmed, decimals);

  return value === null ? { status: "invalid" } : { status: "ok", value };
};

export const readCell = (row: CsvRow, index: number): string =>
  index < 0 ? "" : (row.cells[index] ?? "");

export const readRequiredMinor = (
  row: CsvRow,
  index: number,
  decimals: number,
): MinorResult => {
  const parsed = parseMinor(readCell(row, index), decimals);

  if (parsed.status === "ok") {
    return { ok: true, value: parsed.value };
  }

  return {
    ok: false,
    reason: parsed.status === "empty" ? "missingAmount" : "invalidAmount",
  };
};

export const isBlankRow = (cells: readonly string[]): boolean =>
  cells.every((cell) => cell.trim() === "");

export const findColumn = (header: readonly string[], name: string): number =>
  header.findIndex((column) => column.trim() === name);

export const unrecognisedColumnRows = (
  rows: readonly (readonly string[])[],
  from = 0,
): CsvImportUnrecognisedRow[] =>
  rows.flatMap((cells, index) =>
    index < from || isBlankRow(cells)
      ? []
      : [
          {
            line: index + 1,
            raw: cells.join(","),
            reason: "unrecognisedColumns" as const,
          },
        ],
  );

export type EventBaseInput = {
  namespace: LedgerEventIdNamespace;
  externalId: string;
  occurredAt: number;
  settlementCurrency: string;
  sats: number;
  feeSats: number | null;
  description: string;
  txid: string;
  sourceId: string;
  sourceLabel: string | null;
  now: number;
};

export const buildEventBase = ({
  namespace,
  externalId,
  occurredAt,
  settlementCurrency,
  sats,
  feeSats,
  description,
  txid,
  sourceId,
  sourceLabel,
  now,
}: EventBaseInput) => {
  const trimmedDescription = description.trim();
  const trimmedTxid = txid.trim();

  return {
    id: makeLedgerEventId(namespace, externalId),
    updatedAt: now,
    occurredAt,
    settlementCurrency,
    sats,
    feeSats,
    description: trimmedDescription === "" ? null : trimmedDescription,
    note: null,
    sourceId,
    sourceLabel,
    counterparty: null,
    externalId,
    txid: trimmedTxid === "" ? null : trimmedTxid,
  };
};
