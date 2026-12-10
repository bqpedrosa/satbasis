import {
  type CsvImportReport,
  type CsvImportRowReason,
  type CsvImportUnrecognisedRow,
  type LedgerEvent,
  STRIKE_CSV_TRANSACTION_TYPES,
  type StatementCsvParseOptions,
  type StrikeCsvDeposit,
  type StrikeCsvParseResult,
  type StrikeCsvTransactionType,
} from "../contract";
import {
  buildEventBase,
  type CsvRow,
  findColumn,
  isBlankRow,
  parseCsv,
  parseMinor,
  readCell,
  readRequiredMinor,
  unrecognisedColumnRows,
} from "../csv";
import { LEDGER_EVENT_ID_NAMESPACE } from "../ledger";

const FIAT_DECIMALS = 2;
const SATS_DECIMALS = 8;
const COMPLETED_STATUS = "completed";

const COLUMNS = {
  transactionId: "Transaction ID",
  reference: "Reference",
  time: "Time (UTC)",
  dateTime: "Date & Time (UTC)",
  status: "Status",
  type: "Transaction Type",
  description: "Description",
  transactionHash: "Transaction Hash",
} as const;

const FIAT_AMOUNT_PATTERN = /^Amount (.+)$/;
const TIMESTAMP_PATTERN =
  /^([A-Za-z]{3}) (\d{1,2}) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/;

const MONTHS: readonly string[] = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

export type ParseStrikeCsvOptions = StatementCsvParseOptions;

type ColumnMap = {
  transactionId: number;
  time: number;
  status: number;
  type: number;
  description: number;
  transactionHash: number;
  amountFiat: number;
  amountBtc: number;
  feeBtc: number;
};

type ResolvedColumns = {
  settlementCurrency: string;
  columns: ColumnMap;
};

type RowContext = ResolvedColumns & {
  sourceId: string;
  sourceLabel: string | null;
  now: number;
};

type RowFacts = {
  transactionId: string;
  occurredAt: number;
};

type SatsResult =
  | { ok: true; sats: number; feeSats: number | null }
  | { ok: false; reason: "missingAmount" | "invalidAmount" };

type RowOutcome =
  | { kind: "event"; event: LedgerEvent }
  | { kind: "deposit"; deposit: StrikeCsvDeposit }
  | { kind: "skip" }
  | { kind: "unrecognised"; reason: CsvImportRowReason };

const parseTimestamp = (raw: string): number | null => {
  const match = TIMESTAMP_PATTERN.exec(raw.trim());

  if (match === null) {
    return null;
  }

  const [, monthLabel, day, year, hour, minute, second] = match;
  const month = MONTHS.indexOf(monthLabel.toLowerCase());

  if (month < 0) {
    return null;
  }

  const timestamp = Date.UTC(
    Number(year),
    month,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  const date = new Date(timestamp);

  const roundTrips =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === month &&
    date.getUTCDate() === Number(day) &&
    date.getUTCHours() === Number(hour) &&
    date.getUTCMinutes() === Number(minute) &&
    date.getUTCSeconds() === Number(second);

  return roundTrips ? timestamp : null;
};

const mapTransactionType = (raw: string): StrikeCsvTransactionType | null => {
  const value = raw.trim().toLowerCase();

  return STRIKE_CSV_TRANSACTION_TYPES.find((type) => type === value) ?? null;
};

const readSettlementCurrency = (header: readonly string[]): string | null => {
  for (const column of header) {
    const match = FIAT_AMOUNT_PATTERN.exec(column.trim());

    if (match === null) {
      continue;
    }

    const currency = match[1];

    if (currency.toUpperCase() !== "BTC") {
      return currency;
    }
  }

  return null;
};

const readSats = (row: CsvRow, columns: ColumnMap): SatsResult => {
  const btc = readRequiredMinor(row, columns.amountBtc, SATS_DECIMALS);

  if (!btc.ok) {
    return btc;
  }

  const fee = parseMinor(readCell(row, columns.feeBtc), SATS_DECIMALS);

  if (fee.status === "invalid") {
    return { ok: false, reason: "invalidAmount" };
  }

  return {
    ok: true,
    sats: Math.abs(btc.value),
    feeSats: fee.status === "ok" ? fee.value : null,
  };
};

const findColumnWithFallback = (
  header: readonly string[],
  names: readonly string[],
): number => {
  for (const name of names) {
    const index = findColumn(header, name);

    if (index >= 0) {
      return index;
    }
  }

  return -1;
};

const resolveColumns = (header: readonly string[]): ResolvedColumns | null => {
  const settlementCurrency = readSettlementCurrency(header);

  if (settlementCurrency === null) {
    return null;
  }

  const columns: ColumnMap = {
    transactionId: findColumnWithFallback(header, [
      COLUMNS.transactionId,
      COLUMNS.reference,
    ]),
    time: findColumnWithFallback(header, [COLUMNS.time, COLUMNS.dateTime]),
    status: findColumn(header, COLUMNS.status),
    type: findColumn(header, COLUMNS.type),
    description: findColumn(header, COLUMNS.description),
    transactionHash: findColumn(header, COLUMNS.transactionHash),
    amountFiat: findColumn(header, `Amount ${settlementCurrency}`),
    amountBtc: findColumn(header, "Amount BTC"),
    feeBtc: findColumn(header, "Fee BTC"),
  };

  const hasRequiredColumns =
    columns.transactionId >= 0 &&
    columns.time >= 0 &&
    columns.type >= 0 &&
    columns.amountFiat >= 0 &&
    columns.amountBtc >= 0;

  return hasRequiredColumns ? { settlementCurrency, columns } : null;
};

const eventBase = (
  row: CsvRow,
  context: RowContext,
  facts: RowFacts,
  amounts: { sats: number; feeSats: number | null },
) =>
  buildEventBase({
    namespace: LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
    externalId: facts.transactionId,
    occurredAt: facts.occurredAt,
    settlementCurrency: context.settlementCurrency,
    sats: amounts.sats,
    feeSats: amounts.feeSats,
    description: readCell(row, context.columns.description),
    txid: readCell(row, context.columns.transactionHash),
    sourceId: context.sourceId,
    sourceLabel: context.sourceLabel,
    now: context.now,
  });

const mapDeposit = (
  row: CsvRow,
  context: RowContext,
  facts: RowFacts,
): RowOutcome => {
  const fiat = readRequiredMinor(
    row,
    context.columns.amountFiat,
    FIAT_DECIMALS,
  );

  if (!fiat.ok) {
    return { kind: "unrecognised", reason: fiat.reason };
  }

  return {
    kind: "deposit",
    deposit: {
      transactionId: facts.transactionId,
      occurredAt: facts.occurredAt,
      settlementCurrency: context.settlementCurrency,
      amountMinor: Math.abs(fiat.value),
    },
  };
};

const mapPurchase = (
  row: CsvRow,
  context: RowContext,
  facts: RowFacts,
): RowOutcome => {
  const sats = readSats(row, context.columns);

  if (!sats.ok) {
    return { kind: "unrecognised", reason: sats.reason };
  }

  const fiat = readRequiredMinor(
    row,
    context.columns.amountFiat,
    FIAT_DECIMALS,
  );

  if (!fiat.ok) {
    return { kind: "unrecognised", reason: fiat.reason };
  }

  return {
    kind: "event",
    event: {
      ...eventBase(row, context, facts, sats),
      type: "acquisition",
      amountMinor: Math.abs(fiat.value),
      basisProvenance: "recorded",
      classification: null,
    },
  };
};

type RowMapper = (
  row: CsvRow,
  context: RowContext,
  facts: RowFacts,
) => RowOutcome;

const TRANSFER_VARIANTS = {
  selfTransferOut: {
    type: "selfTransferOut",
    pairingStatus: "pending",
    pairedEventId: null,
  },
  selfTransferIn: {
    type: "selfTransferIn",
    pairingStatus: "pending",
    pairedEventId: null,
  },
} as const;

const mapTransfer =
  (type: keyof typeof TRANSFER_VARIANTS): RowMapper =>
  (row, context, facts) => {
    const sats = readSats(row, context.columns);

    if (!sats.ok) {
      return { kind: "unrecognised", reason: sats.reason };
    }

    return {
      kind: "event",
      event: {
        ...eventBase(row, context, facts, sats),
        ...TRANSFER_VARIANTS[type],
      },
    };
  };

const ROW_MAPPERS: Record<StrikeCsvTransactionType, RowMapper> = {
  deposit: mapDeposit,
  purchase: mapPurchase,
  send: mapTransfer("selfTransferOut"),
  receive: mapTransfer("selfTransferIn"),
  credit: mapTransfer("selfTransferIn"),
};

const mapRow = (row: CsvRow, context: RowContext): RowOutcome => {
  const { columns } = context;
  const transactionId = readCell(row, columns.transactionId).trim();

  if (transactionId === "") {
    return { kind: "unrecognised", reason: "missingTransactionId" };
  }

  const type = mapTransactionType(readCell(row, columns.type));

  if (type === null) {
    return { kind: "unrecognised", reason: "unrecognisedType" };
  }

  const statusPresent = columns.status >= 0;

  if (
    statusPresent &&
    readCell(row, columns.status).trim().toLowerCase() !== COMPLETED_STATUS
  ) {
    return { kind: "skip" };
  }

  const occurredAt = parseTimestamp(readCell(row, columns.time));

  if (occurredAt === null) {
    return { kind: "unrecognised", reason: "invalidDate" };
  }

  const facts: RowFacts = { transactionId, occurredAt };

  return ROW_MAPPERS[type](row, context, facts);
};

export const parseStrikeCsv = (
  text: string,
  { fileName, sourceId, sourceLabel, now }: ParseStrikeCsvOptions,
): StrikeCsvParseResult => {
  const events: LedgerEvent[] = [];
  const deposits: StrikeCsvDeposit[] = [];
  const unrecognisedRows: CsvImportUnrecognisedRow[] = [];
  let skipped = 0;

  const toResult = (
    settlementCurrency: string | null,
  ): StrikeCsvParseResult => ({
    settlementCurrency,
    events,
    deposits,
    report: {
      fileName,
      imported: events.length + deposits.length,
      updated: 0,
      skipped,
      duplicated: 0,
      unrecognisedRows,
    } satisfies CsvImportReport,
  });

  const rows = parseCsv(text);
  const header = rows[0];

  if (header === undefined) {
    return toResult(null);
  }

  const resolved = resolveColumns(header);

  if (resolved === null) {
    unrecognisedRows.push(...unrecognisedColumnRows(rows));

    return toResult(null);
  }

  const context: RowContext = { ...resolved, sourceId, sourceLabel, now };

  for (let index = 1; index < rows.length; index += 1) {
    const cells = rows[index];
    const row: CsvRow = { line: index + 1, cells, raw: cells.join(",") };

    if (isBlankRow(cells)) {
      continue;
    }

    const outcome = mapRow(row, context);

    switch (outcome.kind) {
      case "event":
        events.push(outcome.event);
        break;
      case "deposit":
        deposits.push(outcome.deposit);
        break;
      case "skip":
        skipped += 1;
        break;
      case "unrecognised":
        unrecognisedRows.push({
          line: row.line,
          raw: row.raw,
          reason: outcome.reason,
        });
        break;
    }
  }

  return toResult(resolved.settlementCurrency);
};
