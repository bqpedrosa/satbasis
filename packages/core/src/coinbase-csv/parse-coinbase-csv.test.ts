import { describe, expect, it } from "vitest";
import { ledgerEventSchema } from "../contract";
import {
  COINBASE_CSV_EXPORT,
  COINBASE_CSV_HEADER,
  COINBASE_CSV_MISSING_COLUMNS,
  COINBASE_CSV_NO_CURRENCY,
  COINBASE_CSV_OTHER_ASSET,
  COINBASE_CSV_PREAMBLE,
} from "../fixtures";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import { parseCoinbaseCsv } from "./parse-coinbase-csv";

const NOW = Date.UTC(2026, 9, 1);
const OPTIONS = {
  fileName: "coinbase-transactions.csv",
  sourceId: "src_coinbase",
  sourceLabel: "Coinbase",
  now: NOW,
} as const;

const JANUARY_2 = Date.UTC(2024, 0, 2, 10, 0, 0);

type RowInput = {
  id?: string;
  timestamp?: string;
  type?: string;
  asset?: string;
  quantity?: string;
  currency?: string;
  total?: string;
  notes?: string;
  sender?: string;
  recipient?: string;
};

const cell = (value: string): string =>
  value.includes(",") ? `"${value.replaceAll('"', '""')}"` : value;

const coinbaseCsv = (
  rows: readonly RowInput[],
  preamble: readonly string[] = COINBASE_CSV_PREAMBLE,
): string =>
  [
    ...preamble,
    COINBASE_CSV_HEADER,
    ...rows.map((row) =>
      [
        row.id ?? "cb-buy-0001",
        row.timestamp ?? "2024-01-05 09:30:00 UTC",
        row.type ?? "Advanced Trade Buy",
        row.asset ?? "BTC",
        row.quantity ?? "0.01000000",
        row.currency ?? "EUR",
        "90000.00",
        "€900.00",
        row.total ?? "€900.00",
        "€0.00",
        row.notes ?? "",
        row.sender ?? "",
        row.recipient ?? "",
      ]
        .map(cell)
        .join(","),
    ),
  ].join("\n");

const parse = (text: string) => parseCoinbaseCsv(text, OPTIONS);

describe("parseCoinbaseCsv", () => {
  it("parses an export whose header follows the report preamble", () => {
    const { settlementCurrency, events, report } = parse(COINBASE_CSV_EXPORT);

    expect(settlementCurrency).toBe("EUR");
    expect(report).toMatchObject({
      fileName: "coinbase-transactions.csv",
      imported: 5,
      updated: 0,
      skipped: 0,
      duplicated: 0,
    });
    expect(report.unrecognisedRows).toEqual([]);
    expect(events).toHaveLength(5);
    expect(report.imported).toBe(events.length);
    expect(
      events.every((event) => ledgerEventSchema.safeParse(event).success),
    ).toBe(true);
  });

  it("reports every row unrecognised when no header row can be found", () => {
    const { events, report } = parse(COINBASE_CSV_MISSING_COLUMNS);

    expect(events).toEqual([]);
    expect(report.unrecognisedRows).toEqual([
      { line: 1, raw: "id,date,kind,value", reason: "unrecognisedColumns" },
      { line: 2, raw: "1,2025-01-08,buy,100", reason: "unrecognisedColumns" },
    ]);
    expect(report.imported).toBe(0);
  });

  it.each(["Advanced Trade Buy", "Buy"])(
    "maps a %s to a recorded acquisition",
    (type) => {
      const { events } = parse(
        coinbaseCsv([
          {
            id: "cb-buy-0001",
            type,
            timestamp: "2024-01-05 09:30:00 UTC",
            quantity: "0.01000000",
            total: "€900.00",
          },
        ]),
      );
      const [acquisition] = events;

      expect(acquisition).toMatchObject({
        type: "acquisition",
        amountMinor: 90_000,
        sats: 1_000_000,
        basisProvenance: "recorded",
        settlementCurrency: "EUR",
        occurredAt: Date.UTC(2024, 0, 5, 9, 30),
        feeSats: null,
        txid: null,
        externalId: "cb-buy-0001",
        sourceId: "src_coinbase",
        sourceLabel: "Coinbase",
        updatedAt: NOW,
      });
      expect(acquisition?.id).toBe(
        makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.coinbaseCsv, "cb-buy-0001"),
      );
    },
  );

  it("maps a Send to a pending self transfer out with no fiat amount", () => {
    const { events } = parse(
      coinbaseCsv([
        {
          id: "cb-send-0001",
          type: "Send",
          timestamp: "2024-02-05 12:00:00 UTC",
          quantity: "-0.00050000",
          total: "€45.00",
        },
      ]),
    );
    const [send] = events;

    expect(send).toMatchObject({
      type: "selfTransferOut",
      sats: 50_000,
      pairingStatus: "pending",
      pairedEventId: null,
      feeSats: null,
      txid: null,
    });
    expect(send).not.toHaveProperty("amountMinor");
    expect(send).not.toHaveProperty("basisProvenance");
    expect(send).not.toHaveProperty("classification");
  });

  it("maps an Advanced Trade Sell to a recorded disposal", () => {
    const { events } = parse(
      coinbaseCsv([
        {
          id: "cb-sell-0001",
          type: "Advanced Trade Sell",
          timestamp: "2024-02-20 16:45:00 UTC",
          quantity: "-0.00200000",
          total: "€180.00",
        },
      ]),
    );
    const [disposal] = events;

    expect(disposal).toMatchObject({
      type: "disposal",
      sats: 200_000,
      amountMinor: 18_000,
      basisProvenance: "recorded",
    });
  });

  it("maps a plain Sell row to a disposal", () => {
    const { events, report } = parse(
      coinbaseCsv([
        {
          id: "cb-sell-plain-20221216",
          type: "Sell",
          timestamp: "2022-12-16 14:25:00 UTC",
          quantity: "-0.00011170",
          total: "€1.84",
          notes: "  Sold  ",
        },
        {
          id: "cb-sell-plain-blank-notes",
          type: "sell",
          timestamp: "2022-12-16 15:00:00 UTC",
          quantity: "-0.00011170",
          total: "€1.84",
        },
      ]),
    );
    const [disposal, blankNotes] = events;

    expect(events).toHaveLength(2);
    expect(disposal).toMatchObject({
      type: "disposal",
      sats: 11_170,
      amountMinor: 184,
      basisProvenance: "recorded",
      externalId: "cb-sell-plain-20221216",
      occurredAt: Date.UTC(2022, 11, 16, 14, 25, 0),
      settlementCurrency: "EUR",
      description: "Sold",
      feeSats: null,
      txid: null,
      note: null,
      counterparty: null,
    });
    expect(disposal?.id).toBe(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.coinbaseCsv,
        "cb-sell-plain-20221216",
      ),
    );
    expect(blankNotes).toMatchObject({
      type: "disposal",
      sats: 11_170,
      description: null,
    });
    expect(report.unrecognisedRows).toEqual([]);
    expect(report.imported).toBe(2);
    expect(report.imported).toBe(events.length);
    expect(
      report.imported +
        report.updated +
        report.skipped +
        report.duplicated +
        report.unrecognisedRows.length,
    ).toBe(2);
  });

  it("applies the same amount readings and guards to a plain Sell row", () => {
    const rounded = parse(
      coinbaseCsv([
        { type: "Sell", quantity: "-0.00011170", total: "€1.00572" },
      ]),
    );
    expect(rounded.events[0]).toMatchObject({
      type: "disposal",
      sats: 11_170,
      amountMinor: 101,
    });
    const failures: readonly [RowInput, string][] = [
      [{ type: "Sell", total: "" }, "missingAmount"],
      [{ type: "Sell", total: "€1.0O0" }, "invalidAmount"],
      [{ type: "Sell", quantity: "" }, "missingAmount"],
      [{ type: "Sell", quantity: "not-a-number" }, "invalidAmount"],
      [{ type: "Sell", asset: "ETH" }, "unrecognisedAsset"],
      [{ type: "Sell", currency: "" }, "unrecognisedCurrency"],
      [{ type: "Sell", id: "" }, "missingTransactionId"],
      [{ type: "Sell", timestamp: "NotADate" }, "invalidDate"],
    ];
    for (const [row, reason] of failures) {
      const { events, report } = parse(coinbaseCsv([row]));
      expect(events).toEqual([]);
      expect(report.unrecognisedRows).toEqual([
        expect.objectContaining({ reason }),
      ]);
      expect(report.unrecognisedRows[0]?.reason).not.toBe("unrecognisedType");
    }
    const differing = parse(
      coinbaseCsv([
        { id: "cb-sell-eur", type: "Sell", quantity: "-0.00011170" },
        {
          id: "cb-sell-usd",
          type: "Sell",
          quantity: "-0.00011170",
          currency: "USD",
        },
      ]),
    );
    expect(differing.events).toHaveLength(1);
    expect(differing.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedCurrency" }),
    ]);
  });

  it("keeps the eight standing unmapped types unrecognised", () => {
    const types = [
      "Convert",
      "Staking Income",
      "Rewards Income",
      "Coinbase Earn",
      "Learning Rewards",
      "Asset Migration",
      "Pro Withdrawal",
      "Pro Deposit",
    ] as const;
    for (const type of types) {
      const { events, report } = parse(coinbaseCsv([{ type }]));
      expect(events).toEqual([]);
      expect(report.unrecognisedRows).toEqual([
        expect.objectContaining({ reason: "unrecognisedType" }),
      ]);
      expect(report.imported).toBe(0);
    }
  });

  it("maps a Receive to a pending self transfer in, not an acquisition", () => {
    const { events } = parse(COINBASE_CSV_EXPORT);
    const receive = events.find(
      (event) => event.externalId === "cb-receive-0001",
    );

    expect(receive).toMatchObject({
      type: "selfTransferIn",
      occurredAt: JANUARY_2,
      sats: 100_000,
      pairingStatus: "pending",
      pairedEventId: null,
      settlementCurrency: "EUR",
      feeSats: null,
      txid: null,
    });
    expect(receive).not.toHaveProperty("amountMinor");
    expect(receive).not.toHaveProperty("basisProvenance");
    expect(receive).not.toHaveProperty("classification");
    expect(receive?.type).not.toBe("unknownBasisAcquisition");
  });

  it("tells a row with no bitcoin apart from one it could not read", () => {
    const { events, report } = parse(
      coinbaseCsv([
        {
          id: "cb-withdrawal",
          type: "Withdrawal",
          asset: "EUR",
          quantity: "-333.20",
          total: "€333.20",
        },
        { id: "cb-eth-buy", asset: "ETH" },
        { id: "cb-staking", type: "Staking Income" },
        { id: "cb-bad-date", timestamp: "NotADate" },
      ]),
    );

    expect(events).toEqual([]);
    expect(report.unrecognisedRows.map((row) => row.reason)).toEqual([
      "unrecognisedAsset",
      "unrecognisedAsset",
      "unrecognisedType",
      "invalidDate",
    ]);
    expect(report.unrecognisedRows).toHaveLength(4);
  });

  it("counts every body row exactly once, the fiat rows told apart", () => {
    const { report } = parse(
      coinbaseCsv([
        { id: "cb-buy-0001" },
        { id: "cb-withdrawal", type: "Withdrawal", asset: "EUR" },
        { id: "cb-staking", type: "Staking Income" },
        { id: "cb-bad-date", timestamp: "NotADate" },
      ]),
    );

    expect(report.imported).toBe(1);
    expect(report.updated).toBe(0);
    expect(report.skipped).toBe(0);
    expect(report.duplicated).toBe(0);
    expect(
      report.imported +
        report.updated +
        report.skipped +
        report.duplicated +
        report.unrecognisedRows.length,
    ).toBe(4);
  });

  it("reads no row of an export whose every row holds no bitcoin", () => {
    const { settlementCurrency, events, report } = parse(
      coinbaseCsv([
        { id: "cb-eur", type: "Withdrawal", asset: "EUR" },
        { id: "cb-eth", type: "Buy", asset: "ETH" },
      ]),
    );

    expect(settlementCurrency).toBeNull();
    expect(events).toEqual([]);
    expect(report.unrecognisedRows.map((row) => row.reason)).toEqual([
      "unrecognisedAsset",
      "unrecognisedAsset",
    ]);
  });

  it("reports a non-BTC asset, a blank currency and an unknown type with their own reasons", () => {
    const otherAsset = parse(COINBASE_CSV_OTHER_ASSET);
    const blankCurrency = parse(
      coinbaseCsv([{ currency: "", total: "€900.00" }]),
    );
    const unknownType = parse(coinbaseCsv([{ type: "Staking Income" }]));
    const inheritedName = parse(coinbaseCsv([{ type: "constructor" }]));

    expect(otherAsset.events).toHaveLength(1);
    expect(otherAsset.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedAsset" }),
    ]);
    expect(blankCurrency.events).toEqual([]);
    expect(blankCurrency.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedCurrency" }),
    ]);
    expect(unknownType.events).toEqual([]);
    expect(unknownType.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedType" }),
    ]);
    expect(inheritedName.events).toEqual([]);
    expect(inheritedName.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedType" }),
    ]);
  });

  it("rounds the fee-inclusive total half-up, away from zero, in minor units", () => {
    const cases: readonly [string, number][] = [
      ["€1.00572", 101],
      ["€1.005", 101],
      ["€1.004999", 100],
      ["€1,234.567", 123_457],
      ["€1,234.564", 123_456],
      ["€0.004", 0],
      ["€900.00", 90_000],
    ];

    for (const [total, expected] of cases) {
      const { events, report } = parse(coinbaseCsv([{ total }]));

      expect(report.unrecognisedRows).toEqual([]);
      expect(events[0]).toMatchObject({ amountMinor: expected });
    }
  });

  it("reads both timestamp forms as the same epoch milliseconds", () => {
    const utc = parse(coinbaseCsv([{ timestamp: "2024-01-02 10:00:00 UTC" }]));
    const offset = parse(
      coinbaseCsv([{ timestamp: "2024-01-02 11:00:00 +01:00" }]),
    );

    expect(utc.events[0]?.occurredAt).toBe(JANUARY_2);
    expect(offset.events[0]?.occurredAt).toBe(JANUARY_2);
  });

  it("reports an unreadable timestamp instead of writing an event at epoch 0", () => {
    const { events, report } = parse(coinbaseCsv([{ timestamp: "NotADate" }]));

    expect(events).toEqual([]);
    expect(report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidDate" }),
    ]);
  });

  it("leaves feeSats and txid null even when an address column is filled", () => {
    const { events } = parse(
      coinbaseCsv([
        {
          type: "Send",
          sender: "external-address-placeholder",
          recipient: "another-address-placeholder",
        },
      ]),
    );

    expect(events[0]).toMatchObject({ feeSats: null, txid: null });
    expect(events[0]?.counterparty).toBeNull();
    expect(events[0]?.note).toBeNull();
  });

  it("reports a missing or unreadable amount instead of a zero", () => {
    const missingQuantity = parse(coinbaseCsv([{ quantity: "" }]));
    const invalidQuantity = parse(coinbaseCsv([{ quantity: "not-a-number" }]));
    const missingTotal = parse(coinbaseCsv([{ total: "" }]));
    const invalidTotal = parse(coinbaseCsv([{ total: "€1.0.0" }]));
    const letterInTotal = parse(coinbaseCsv([{ total: "€1.0O0" }]));
    const wordsAfterTotal = parse(coinbaseCsv([{ total: "12 apples" }]));
    const digitsInWords = parse(coinbaseCsv([{ total: "abc123def" }]));
    const unreadableDisposal = parse(
      coinbaseCsv([{ type: "Advanced Trade Sell", total: "€1.0O0" }]),
    );

    expect(missingQuantity.events).toEqual([]);
    expect(missingQuantity.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "missingAmount" }),
    ]);
    expect(invalidQuantity.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
    expect(missingTotal.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "missingAmount" }),
    ]);
    expect(invalidTotal.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
    expect(letterInTotal.events).toEqual([]);
    expect(letterInTotal.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
    expect(wordsAfterTotal.events).toEqual([]);
    expect(wordsAfterTotal.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
    expect(digitsInWords.events).toEqual([]);
    expect(digitsInWords.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
    expect(unreadableDisposal.events).toEqual([]);
    expect(unreadableDisposal.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidAmount" }),
    ]);
  });

  it("fixes the export's currency on the first BTC row that carries one", () => {
    const { settlementCurrency, events, report } = parse(
      coinbaseCsv(
        [
          { id: "cb-buy-blank", currency: "" },
          { id: "cb-buy-usd", currency: "USD" },
          { id: "cb-buy-usd-2", currency: "USD" },
        ],
        COINBASE_CSV_PREAMBLE,
      ),
    );

    expect(settlementCurrency).toBe("USD");
    expect(events).toHaveLength(2);
    expect(events.every((event) => event.settlementCurrency === "USD")).toBe(
      true,
    );
    expect(report.unrecognisedRows).toEqual([
      expect.objectContaining({
        line: 5,
        reason: "unrecognisedCurrency",
      }),
    ]);
  });

  it("refuses an export in which no BTC row carries a currency", () => {
    const { settlementCurrency, events, report } = parse(
      COINBASE_CSV_NO_CURRENCY,
    );

    expect(settlementCurrency).toBeNull();
    expect(events).toEqual([]);
    expect(report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "unrecognisedCurrency" }),
    ]);
  });

  it("fills description from a trimmed Notes cell and null when blank", () => {
    const { events } = parse(
      coinbaseCsv([
        { id: "cb-buy-notes", notes: "  Monthly buy  " },
        { id: "cb-buy-blank", notes: "" },
      ]),
    );
    const [withNotes, blank] = events;

    expect(withNotes?.description).toBe("Monthly buy");
    expect(blank?.description).toBeNull();
    expect(withNotes?.note).toBeNull();
    expect(withNotes?.counterparty).toBeNull();
  });

  it("computes a different id from the same external id under the Strike namespace", () => {
    const { events } = parse(coinbaseCsv([{ id: "shared-external-id" }]));

    expect(events[0]?.id).not.toBe(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
        "shared-external-id",
      ),
    );
  });

  it("writes no deposit rows", () => {
    const result = parse(COINBASE_CSV_EXPORT);

    expect(result).not.toHaveProperty("deposits");
    expect(result.report.imported).toBe(result.events.length);
    expect(result.report.skipped).toBe(0);
  });
});
