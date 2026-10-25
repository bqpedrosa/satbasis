import { describe, expect, it } from "vitest";
import { parseCoinbaseCsv } from "../coinbase-csv";
import { COINBASE_CSV_EXPORT } from "../fixtures";
import { makePrices } from "../test/prices";
import { resolveEstimatedBasis } from "./basis";
import { computeLots } from "./compute-lots";
import { FIFO_LOT_STRATEGY } from "./strategy";

const NOW = Date.UTC(2026, 9, 1);
const RECEIVE_AT = Date.UTC(2024, 0, 2, 10, 0, 0);

const parseExport = () =>
  parseCoinbaseCsv(COINBASE_CSV_EXPORT, {
    fileName: "coinbase-transactions.csv",
    sourceId: "src_coinbase",
    sourceLabel: "Coinbase",
    now: NOW,
  });

describe("the Coinbase export in the accounting engine", () => {
  it("opens a null-basis lot for an unresolved self-transfer in", () => {
    const receive = parseExport().events.filter(
      (event) => event.type === "selfTransferIn",
    );

    expect(receive).toHaveLength(1);

    const lots = computeLots(receive, FIFO_LOT_STRATEGY, []);

    expect(lots.unknownBasisSats).toBe(100_000);
    expect(lots.totalBasisMinor).toBe(0);
    expect(lots.lots).toEqual([
      expect.objectContaining({
        satsRemaining: 100_000,
        basisMinor: null,
        basisProvenance: "unknown",
      }),
    ]);
  });

  it("reports an unvalued receipt as estimated when a price point exists", () => {
    const receive = parseExport().events.filter(
      (event) => event.type === "selfTransferIn",
    );
    const lots = computeLots(receive, FIFO_LOT_STRATEGY, []);
    const prices = makePrices([[RECEIVE_AT - 86_400_000, 90_000]], "EUR");

    expect(resolveEstimatedBasis(lots, prices).coverage).toEqual({
      knownSats: 0,
      estimatedSats: 100_000,
      unknownSats: 0,
      knownBasisMinor: 0,
      estimatedBasisMinor: 9_000,
    });
  });

  it("reports it as unknown when no usable price point precedes it", () => {
    const receive = parseExport().events.filter(
      (event) => event.type === "selfTransferIn",
    );
    const lots = computeLots(receive, FIFO_LOT_STRATEGY, []);

    expect(resolveEstimatedBasis(lots, makePrices([], "EUR")).coverage).toEqual(
      {
        knownSats: 0,
        estimatedSats: 0,
        unknownSats: 100_000,
        knownBasisMinor: 0,
        estimatedBasisMinor: 0,
      },
    );
  });

  it("leaves no null-basis sats when a later disposal consumes the receipt's lot", () => {
    const { events } = parseExport();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, []);
    const basis = resolveEstimatedBasis(
      lots,
      makePrices([[RECEIVE_AT - 86_400_000, 90_000]], "EUR"),
    );

    expect(lots.unknownBasisSats).toBe(0);
    expect(lots.totalBasisMinor).toBe(126_000);
    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      1_400_000,
    );
    expect(basis.coverage).toEqual({
      knownSats: 1_400_000,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 126_000,
      estimatedBasisMinor: 0,
    });
  });
});
