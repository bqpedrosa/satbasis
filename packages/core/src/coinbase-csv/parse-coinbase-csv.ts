import type {
  CoinbaseCsvParseResult,
  CsvImportReport,
  CsvImportRowReason,
  CsvImportUnrecognisedRow,
  LedgerEvent,
  StatementCsvParseOptions,
} from "../contract";
import {
  buildEventBase,
  type CsvRow,
  findColumn,
  isBlankRow,
  type MinorParse,
  parseCsv,
  readCell,
  readRequiredMinor,
  unrecognisedColumnRows,
} from "../csv";
import { LEDGER_EVENT_ID_NAMESPACE } from "../ledger";

const FIAT_DECIMALS = 2;
const SATS_DECIMALS = 8;
const ASSET = "BTC";

const COLUMNS = {
  id: "ID",
  timestamp: "Timestamp",
  type: "Transaction Type",
  asset: "Asset",
  quantity: "Quantity Transacted",
  priceCurrency: "Price Currency",
  total: "Total (inclusive of fees and/or spread)",
  notes: "Notes",
} as const;

const REQUIRED_COLUMNS = [
  COLUMNS.id,
  COLUMNS.timestamp,
  COLUMNS.type,
  COLUMNS.asset,
  COLUMNS.quantity,
  COLUMNS.priceCurrency,
  COLUMNS.total,
] as const;

const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})\s*(Z|UTC|[+-]\d{2}:?\d{2})$/i;
const OFFSET_PATTERN = /^([+-])(\d{2}):?(\d{2})$/;
const GROUPING_PATTERN = /,/g;
const LEADING_DECORATION_PATTERN = /^[+-]?\p{Sc}?/u;
const TRAILING_SYMBOL_PATTERN = /\p{Sc}$/u;
const DECIMAL_CLEAN_PATTERN = /^(\d+)(?:\.(\d*))?$/;

const COINBASE_EVENT_TYPES = {
  buy: "acquisition",
  "advanced trade buy": "acquisition",
  send: "selfTransferOut",
  receive: "selfTransferIn",
  "advanced trade sell": "disposal",
  sell: "disposal",
} as const;

type CoinbaseEventType =
  (typeof COINBASE_EVENT_TYPES)[keyof typeof COINBASE_EVENT_TYPES];

type ColumnMap = {
  id: number;
  timestamp: number;
  type: number;
  asset: number;
  quantity: number;
  priceCurrency: number;
  total: number;
  notes: number;
};

type RowContext = {
  columns: ColumnMap;
  settlementCurrency: string;
  sourceId: string;
  sourceLabel: string | null;
  now: number;
};

type RowOutcome =
  | { kind: "event"; event: LedgerEvent }
  | { kind: "unrecognised"; reason: CsvImportRowReason };

const resolveColumns = (header: readonly string[]): ColumnMap | null => {
  const hasRequiredColumns = REQUIRED_COLUMNS.every(
    (name) => findColumn(header, name) >= 0,
  );

  if (!hasRequiredColumns) {
    return null;
  }

  return {
    id: findColumn(header, COLUMNS.id),
    timestamp: findColumn(header, COLUMNS.timestamp),
    type: findColumn(header, COLUMNS.type),
    asset: findColumn(header, COLUMNS.asset),
    quantity: findColumn(header, COLUMNS.quantity),
    priceCurrency: findColumn(header, COLUMNS.priceCurrency),
    total: findColumn(header, COLUMNS.total),
    notes: findColumn(header, COLUMNS.notes),
  };
};

const findHeaderIndex = (rows: readonly (readonly string[])[]): number => {
  for (let index = 0; index < rows.length; index += 1) {
    const cells = rows[index];

    if (cells !== undefined && resolveColumns(cells) !== null) {
      return index;
    }
  }

  return -1;
};

const offsetMinutes = (zone: string): number | null => {
  const value = zone.toUpperCase();

  if (value === "Z" || value === "UTC") {
    return 0;
  }

  const match = OFFSET_PATTERN.exec(value);

  if (match === null) {
    return null;
  }

  const [, sign, hours, minutes] = match;
  const magnitude = Number(hours) * 60 + Number(minutes);

  return sign === "-" ? -magnitude : magnitude;
};

const parseTimestamp = (raw: string): number | null => {
  const match = TIMESTAMP_PATTERN.exec(raw.trim());

  if (match === null) {
    return null;
  }

  const [, year, month, day, hour, minute, second, zone = ""] = match;
  const local = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  const date = new Date(local);

  const roundTrips =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day) &&
    date.getUTCHours() === Number(hour) &&
    date.getUTCMinutes() === Number(minute) &&
    date.getUTCSeconds() === Number(second);
  const offset = offsetMinutes(zone);

  if (!roundTrips || offset === null) {
    return null;
  }

  return local - offset * 60_000;
};

const parseCurrencyMinor = (raw: string, decimals: number): MinorParse => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return { status: "empty" };
  }

  const cleaned = trimmed
    .replace(LEADING_DECORATION_PATTERN, "")
    .replace(TRAILING_SYMBOL_PATTERN, "")
    .replace(GROUPING_PATTERN, "")
    .trim();
  const match = DECIMAL_CLEAN_PATTERN.exec(cleaned);

  if (match === null) {
    return { status: "invalid" };
  }

  const [, whole, fraction = ""] = match;
  const head = fraction.slice(0, decimals).padEnd(decimals, "0");
  const next = fraction.charAt(decimals);
  const value = Number(`${whole}${head}`);

  if (!Number.isSafeInteger(value)) {
    return { status: "invalid" };
  }

  return {
    status: "ok",
    value: next !== "" && Number(next) >= 5 ? value + 1 : value,
  };
};

const mapType = (raw: string): CoinbaseEventType | null => {
  const value = raw.trim().toLowerCase();

  if (!Object.hasOwn(COINBASE_EVENT_TYPES, value)) {
    return null;
  }

  return COINBASE_EVENT_TYPES[value as keyof typeof COINBASE_EVENT_TYPES];
};

const mapRow = (row: CsvRow, context: RowContext): RowOutcome => {
  const { columns } = context;
  const externalId = readCell(row, columns.id).trim();

  if (externalId === "") {
    return { kind: "unrecognised", reason: "missingTransactionId" };
  }

  const occurredAt = parseTimestamp(readCell(row, columns.timestamp));

  if (occurredAt === null) {
    return { kind: "unrecognised", reason: "invalidDate" };
  }

  if (readCell(row, columns.asset).trim().toUpperCase() !== ASSET) {
    return { kind: "unrecognised", reason: "unrecognisedAsset" };
  }

  const currency = readCell(row, columns.priceCurrency).trim();

  if (
    currency === "" ||
    currency.toUpperCase() !== context.settlementCurrency.toUpperCase()
  ) {
    return { kind: "unrecognised", reason: "unrecognisedCurrency" };
  }

  const type = mapType(readCell(row, columns.type));

  if (type === null) {
    return { kind: "unrecognised", reason: "unrecognisedType" };
  }

  const quantity = readRequiredMinor(row, columns.quantity, SATS_DECIMALS);

  if (!quantity.ok) {
    return { kind: "unrecognised", reason: quantity.reason };
  }

  const base = buildEventBase({
    namespace: LEDGER_EVENT_ID_NAMESPACE.coinbaseCsv,
    externalId,
    occurredAt,
    settlementCurrency: context.settlementCurrency,
    sats: Math.abs(quantity.value),
    feeSats: null,
    description: readCell(row, columns.notes),
    txid: "",
    sourceId: context.sourceId,
    sourceLabel: context.sourceLabel,
    now: context.now,
  });

  switch (type) {
    case "acquisition":
    case "disposal": {
      const total = parseCurrencyMinor(
        readCell(row, columns.total),
        FIAT_DECIMALS,
      );

      if (total.status !== "ok") {
        return {
          kind: "unrecognised",
          reason: total.status === "empty" ? "missingAmount" : "invalidAmount",
        };
      }

      return type === "acquisition"
        ? {
            kind: "event",
            event: {
              ...base,
              type: "acquisition",
              amountMinor: Math.abs(total.value),
              basisProvenance: "recorded",
              classification: null,
            },
          }
        : {
            kind: "event",
            event: {
              ...base,
              type: "disposal",
              amountMinor: Math.abs(total.value),
              basisProvenance: "recorded",
            },
          };
    }
    case "selfTransferOut":
      return {
        kind: "event",
        event: {
          ...base,
          type: "selfTransferOut",
          pairingStatus: "pending",
          pairedEventId: null,
        },
      };
    case "selfTransferIn":
      return {
        kind: "event",
        event: {
          ...base,
          type: "selfTransferIn",
          pairingStatus: "pending",
          pairedEventId: null,
        },
      };
  }
};

const findSettlementCurrency = (
  rows: readonly (readonly string[])[],
  from: number,
  columns: ColumnMap,
): string | null => {
  for (let index = from; index < rows.length; index += 1) {
    const cells = rows[index];

    if (cells === undefined || isBlankRow(cells)) {
      continue;
    }

    const row: CsvRow = { line: index + 1, cells, raw: cells.join(",") };

    if (readCell(row, columns.asset).trim().toUpperCase() !== ASSET) {
      continue;
    }

    const currency = readCell(row, columns.priceCurrency).trim();

    if (currency !== "") {
      return currency;
    }
  }

  return null;
};

export const parseCoinbaseCsv = (
  text: string,
  { fileName, sourceId, sourceLabel, now }: StatementCsvParseOptions,
): CoinbaseCsvParseResult => {
  const events: LedgerEvent[] = [];
  const unrecognisedRows: CsvImportUnrecognisedRow[] = [];

  const toResult = (
    settlementCurrency: string | null,
  ): CoinbaseCsvParseResult => ({
    settlementCurrency,
    events,
    report: {
      fileName,
      imported: events.length,
      updated: 0,
      skipped: 0,
      duplicated: 0,
      unrecognisedRows,
    } satisfies CsvImportReport,
  });

  const rows = parseCsv(text);
  const headerIndex = findHeaderIndex(rows);

  if (headerIndex === -1) {
    unrecognisedRows.push(...unrecognisedColumnRows(rows));

    return toResult(null);
  }

  const header = rows[headerIndex];
  const columns = header === undefined ? null : resolveColumns(header);

  if (columns === null) {
    return toResult(null);
  }

  const settlementCurrency = findSettlementCurrency(
    rows,
    headerIndex + 1,
    columns,
  );

  if (settlementCurrency === null) {
    for (let index = headerIndex + 1; index < rows.length; index += 1) {
      const cells = rows[index];

      if (cells === undefined || isBlankRow(cells)) {
        continue;
      }

      const row: CsvRow = { line: index + 1, cells, raw: cells.join(",") };
      const asset = readCell(row, columns.asset).trim().toUpperCase();

      unrecognisedRows.push({
        line: row.line,
        raw: row.raw,
        reason: asset === ASSET ? "unrecognisedCurrency" : "unrecognisedAsset",
      });
    }

    return toResult(null);
  }

  const context: RowContext = {
    columns,
    settlementCurrency,
    sourceId,
    sourceLabel,
    now,
  };

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const cells = rows[index];

    if (cells === undefined || isBlankRow(cells)) {
      continue;
    }

    const row: CsvRow = { line: index + 1, cells, raw: cells.join(",") };
    const outcome = mapRow(row, context);

    if (outcome.kind === "event") {
      events.push(outcome.event);
    } else {
      unrecognisedRows.push({
        line: row.line,
        raw: row.raw,
        reason: outcome.reason,
      });
    }
  }

  return toResult(settlementCurrency);
};
