import { describe, expect, it } from "vitest";
import type {
  FxPoint,
  FxSeries,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "../contract";
import type { TransferGroup } from "../ledger";
import {
  makeAcquisition,
  makeDisposal,
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makePrices } from "../test/prices";
import { realisedPnl } from "./realised-pnl";

const T0 = 1_700_000_000_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const TXID = "aa".repeat(32);

const groupOf = (
  id: string,
  outflows: readonly SelfTransferOutEvent[],
  inflows: readonly SelfTransferInEvent[],
): TransferGroup => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  outflowEventIds: outflows.map((outflow) => outflow.id),
  inflowEventIds: inflows.map((inflow) => inflow.id),
  redecidedInflowIds: [],
});

const pair = (
  outflow: SelfTransferOutEvent,
  inflow: SelfTransferInEvent,
): [SelfTransferOutEvent, SelfTransferInEvent] => [
  { ...outflow, pairingStatus: "paired", pairedEventId: inflow.id },
  { ...inflow, pairingStatus: "paired", pairedEventId: outflow.id },
];

const eurPrices = () =>
  makePrices(
    [
      [T0, 30_000],
      [T0 + DAY_MS, 30_000],
    ],
    "EUR",
  );

describe("the realised reading", () => {
  it("realises a fully covered disposal at its recorded proceeds", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        amountMinor: 6_200,
        settlementCurrency: "EUR",
      }),
    ];

    expect(realisedPnl(events, eurPrices(), [])).toEqual([
      {
        eventId: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        unbackedSats: 0,
        proceedsMinor: 6_200,
        currency: "EUR",
        basisMinor: 5_000,
        coverage: {
          knownSats: 100_000,
          estimatedSats: 0,
          unknownSats: 0,
          knownBasisMinor: 5_000,
          estimatedBasisMinor: 0,
        },
        currenciesPresent: ["EUR"],
        gainMinor: 1_200,
      },
    ]);
  });

  it("reads an unpaired outflow as a disposal of its gross sats", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeOutflow({
        id: "evt_send",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
        pairingStatus: "unpaired",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_send");
    expect(rows[0]?.sats).toBe(100_000);
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.coverage.knownSats).toBe(100_000);
    expect(rows[0]?.gainMinor).toBeNull();
  });

  it("reads a disposal's basis only from its own source's lots", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy_cold",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 90_000,
        settlementCurrency: "EUR",
        sourceId: "src_cold",
        sourceLabel: "Cold",
        externalId: "cold_buy",
      }),
      makeAcquisition({
        id: "evt_buy_strike",
        occurredAt: T0 + HOUR_MS,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 150_000,
        amountMinor: 12_000,
        settlementCurrency: "EUR",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_sale");
    expect(rows[0]?.sats).toBe(150_000);
    expect(rows[0]?.unbackedSats).toBe(50_000);
    expect(rows[0]?.basisMinor).toBe(10_000);
    expect(rows[0]?.coverage.knownSats).toBe(100_000);
    expect(rows[0]?.coverage.estimatedSats).toBe(0);
    expect(rows[0]?.coverage.unknownSats).toBe(0);
    expect(rows[0]?.coverage.knownBasisMinor).toBe(10_000);
    expect(rows[0]?.gainMinor).toBe(2_000);
  });

  it("records no fee realisation for a counterpart pair's unplaced excess", () => {
    const [outflow, inflow] = pair(
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 10_000,
        feeSats: 1_000,
        settlementCurrency: "EUR",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + DAY_MS + HOUR_MS,
        sats: 6_000,
        settlementCurrency: "EUR",
      }),
    );
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 10_000,
        amountMinor: 50_000,
        settlementCurrency: "EUR",
      }),
      outflow,
      inflow,
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_out");
    expect(rows[0]?.sats).toBe(1_000);
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.unbackedSats).toBe(0);
  });

  it("realises a declared outflow with no proceeds and no gain", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeOutflow({
        id: "evt_declared",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
        pairingStatus: "disposed",
      }),
      makeOutflow({
        id: "evt_pending",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 20_000,
        settlementCurrency: "EUR",
        pairingStatus: "pending",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_declared");
    expect(rows[0]?.sats).toBe(100_000);
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.coverage.knownSats).toBe(100_000);
    expect(rows[0]?.gainMinor).toBeNull();
  });

  it("reports nothing for a log with no disposal", () => {
    const [outflow, inflow] = pair(
      makeOutflow({ id: "evt_out", occurredAt: T0 + DAY_MS }),
      makeInflow({ id: "evt_in", occurredAt: T0 + DAY_MS + HOUR_MS }),
    );

    expect(
      realisedPnl(
        [
          makeAcquisition({ id: "evt_buy", occurredAt: T0, sats: 500_000 }),
          makeOutflow({
            id: "evt_pending",
            occurredAt: T0 + HOUR_MS,
            sats: 100_000,
            pairingStatus: "pending",
          }),
          outflow,
          inflow,
          makeInflow({
            id: "evt_pending_in",
            occurredAt: T0 + 2 * HOUR_MS,
            sats: 50_000,
            pairingStatus: "pending",
          }),
        ],
        eurPrices(),
        [],
      ),
    ).toEqual([]);
  });

  it("orders two realisations by occurredAt and then id", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 50_000,
      }),
      makeDisposal({
        id: "evt_b",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 100_000,
      }),
      makeDisposal({
        id: "evt_a",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 100_000,
      }),
      makeDisposal({
        id: "evt_c",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
      }),
    ];

    expect(
      realisedPnl(events, eurPrices(), []).map((row) => row.eventId),
    ).toEqual(["evt_c", "evt_a", "evt_b"]);
  });

  it("reads the same log twice into the same rows", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        amountMinor: 6_200,
      }),
    ];

    const first = realisedPnl(events, eurPrices(), []);

    expect(realisedPnl(events, eurPrices(), [])).toEqual(first);
  });

  it("leaves the log and the series unchanged", () => {
    const events: LedgerEvent[] = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
      }),
      makeOutflow({
        id: "evt_send",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        pairingStatus: "unpaired",
      }),
    ];
    const prices = eurPrices();
    const beforeEvents = structuredClone(events);
    const beforePrices = structuredClone(prices);

    realisedPnl(events, prices, []);

    expect(events).toEqual(beforeEvents);
    expect(prices).toEqual(beforePrices);
  });
});

describe("the events that consume", () => {
  it("realises the elected fee of a paired outflow and its tail basis", () => {
    const [outflow, inflow] = pair(
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + DAY_MS + HOUR_MS,
        sats: 99_500,
      }),
    );

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: T0,
          sats: 100_000,
          amountMinor: 10_000,
        }),
        outflow,
        inflow,
      ],
      eurPrices(),
      [],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_out");
    expect(rows[0]?.sats).toBe(500);
    expect(rows[0]?.basisMinor).toBe(50);
    expect(rows[0]?.coverage).toEqual({
      knownSats: 500,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 50,
      estimatedBasisMinor: 0,
    });
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.gainMinor).toBeNull();
  });

  it("names the settlement currency of an event that records no proceeds", () => {
    const [outflow, inflow] = pair(
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + DAY_MS + HOUR_MS,
        sats: 99_500,
        settlementCurrency: "EUR",
      }),
    );

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: T0,
          sats: 100_000,
          amountMinor: 10_000,
          settlementCurrency: "EUR",
        }),
        outflow,
        inflow,
      ],
      eurPrices(),
      [],
    );

    expect(rows[0]?.currency).toBe("EUR");
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.currenciesPresent).toEqual(["EUR"]);
  });

  it("writes no realisation for a zero or absent fee", () => {
    for (const feeSats of [null, 0]) {
      const [outflow, inflow] = pair(
        makeOutflow({
          id: "evt_out",
          occurredAt: T0 + DAY_MS,
          sats: 100_000,
          feeSats,
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: T0 + DAY_MS + HOUR_MS,
          sats: 100_000,
        }),
      );

      expect(
        realisedPnl(
          [
            makeAcquisition({
              id: "evt_buy",
              occurredAt: T0,
              sats: 100_000,
              amountMinor: 10_000,
            }),
            outflow,
            inflow,
          ],
          eurPrices(),
          [],
        ),
      ).toEqual([]);
    }
  });

  it("reads one fee per transaction and not one per outflow", () => {
    const first: SelfTransferOutEvent = {
      ...makeOutflow({
        id: "evt_out_a",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
      }),
      txid: TXID,
      pairingStatus: "paired",
      pairedEventId: null,
    };
    const second: SelfTransferOutEvent = {
      ...makeOutflow({
        id: "evt_out_b",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
      }),
      txid: TXID,
      pairingStatus: "paired",
      pairedEventId: null,
    };
    const inflow = makeInflow({
      id: "evt_in",
      occurredAt: T0 + DAY_MS + HOUR_MS,
      sats: 199_500,
      pairingStatus: "paired",
      pairedEventId: null,
    });

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_buy_1",
          occurredAt: T0,
          sats: 100_000,
          amountMinor: 10_000,
        }),
        makeAcquisition({
          id: "evt_buy_2",
          occurredAt: T0 + 1,
          sats: 100_000,
          amountMinor: 10_000,
        }),
        first,
        second,
        inflow,
      ],
      eurPrices(),
      [groupOf("grp", [first, second], [inflow])],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_out_a");
    expect(rows[0]?.sats).toBe(500);
  });

  it("does not report a group's unplaced sats as a fee", () => {
    const outflow: SelfTransferOutEvent = {
      ...makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
      }),
      pairingStatus: "paired",
      pairedEventId: null,
    };
    const inflow = makeInflow({
      id: "evt_in",
      occurredAt: T0 + DAY_MS + HOUR_MS,
      sats: 98_500,
      pairingStatus: "paired",
      pairedEventId: null,
    });

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: T0,
          sats: 100_000,
          amountMinor: 10_000,
        }),
        outflow,
        inflow,
      ],
      eurPrices(),
      [groupOf("grp", [outflow], [inflow])],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.sats).toBe(500);
    expect(rows[0]?.basisMinor).toBe(50);
  });

  it("moves an accepted group's sats without a realisation", () => {
    const outflow: SelfTransferOutEvent = {
      ...makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: null,
      }),
      pairingStatus: "paired",
      pairedEventId: null,
    };
    const inflow = makeInflow({
      id: "evt_in",
      occurredAt: T0 + DAY_MS + HOUR_MS,
      sats: 100_000,
      pairingStatus: "paired",
      pairedEventId: null,
    });

    expect(
      realisedPnl(
        [
          makeAcquisition({
            id: "evt_buy",
            occurredAt: T0,
            sats: 100_000,
            amountMinor: 10_000,
          }),
          outflow,
          inflow,
        ],
        eurPrices(),
        [groupOf("grp", [outflow], [inflow])],
      ),
    ).toEqual([]);
  });

  it("realises nothing for a pending outflow, a paired movement, an unresolved inflow or an acquisition", () => {
    const [outflow, inflow] = pair(
      makeOutflow({ id: "evt_out", occurredAt: T0 + 2 * HOUR_MS }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + 2 * HOUR_MS + HOUR_MS,
      }),
    );

    expect(
      realisedPnl(
        [
          makeAcquisition({ id: "evt_buy", occurredAt: T0, sats: 500_000 }),
          makeOutflow({
            id: "evt_pending",
            occurredAt: T0 + HOUR_MS,
            sats: 100_000,
            pairingStatus: "pending",
          }),
          outflow,
          inflow,
          makeInflow({
            id: "evt_pending_in",
            occurredAt: T0 + 4 * HOUR_MS,
            sats: 50_000,
            pairingStatus: "pending",
          }),
        ],
        eurPrices(),
        [],
      ),
    ).toEqual([]);
  });

  it("realises nothing for a broken pair", () => {
    expect(
      realisedPnl(
        [
          makeAcquisition({ id: "evt_buy", occurredAt: T0, sats: 100_000 }),
          makeOutflow({
            id: "evt_out",
            occurredAt: T0 + DAY_MS,
            sats: 100_000,
            feeSats: 500,
            pairingStatus: "paired",
            pairedEventId: "evt_absent",
          }),
        ],
        eurPrices(),
        [],
      ),
    ).toEqual([]);
  });
});

describe("the basis a realisation reports", () => {
  it("allocates a partial draw's basis by the lot arithmetic and sums the slices", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy_1",
        occurredAt: T0,
        sats: 30_000,
        amountMinor: 3_000,
      }),
      makeAcquisition({
        id: "evt_buy_2",
        occurredAt: T0 + HOUR_MS,
        sats: 70_000,
        amountMinor: 8_400,
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + 2 * HOUR_MS,
        sats: 50_000,
        amountMinor: 6_000,
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.basisMinor).toBe(5_400);
    expect(rows[0]?.coverage.knownSats).toBe(50_000);
    expect(rows[0]?.coverage.knownBasisMinor).toBe(5_400);
    expect(rows[0]?.gainMinor).toBe(600);
  });

  it("gives a fee the basis of the tail slices of the gross draw", () => {
    const [outflow, inflow] = pair(
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 30_000,
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + DAY_MS + HOUR_MS,
        sats: 70_000,
      }),
    );

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_buy_1",
          occurredAt: T0,
          sats: 60_000,
          amountMinor: 6_000,
        }),
        makeAcquisition({
          id: "evt_buy_2",
          occurredAt: T0 + 1,
          sats: 40_000,
          amountMinor: 8_000,
        }),
        outflow,
        inflow,
      ],
      eurPrices(),
      [],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.sats).toBe(30_000);
    expect(rows[0]?.basisMinor).toBe(6_000);
    expect(rows[0]?.coverage.knownSats).toBe(30_000);
    expect(rows[0]?.coverage.knownBasisMinor).toBe(6_000);
  });

  it("estimates a drawn lot with no recorded basis at its receipt", () => {
    const events = [
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: null,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 20_000,
        settlementCurrency: "EUR",
      }),
    ];
    const fx: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [{ timestamp: T0, rate: 1.25 }],
    };

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.coverage).toEqual({
      knownSats: 0,
      estimatedSats: 50_000,
      unknownSats: 0,
      knownBasisMinor: 0,
      estimatedBasisMinor: 1_500,
    });
    expect(rows[0]?.basisMinor).toBe(1_500);
    expect(rows[0]?.gainMinor).toBe(18_500);
    expect(rows[0]?.currenciesPresent).toEqual(["EUR"]);
  });

  it("counts a draw with no usable point as unknown, not zero", () => {
    const events = [
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: null,
        settlementCurrency: "EUR",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        amountMinor: 20_000,
        settlementCurrency: "EUR",
      }),
    ];
    const prices = makePrices([[T0 + 2 * DAY_MS, 30_000]], "EUR");

    const rows = realisedPnl(events, prices, []);

    expect(rows[0]?.coverage.unknownSats).toBe(100_000);
    expect(rows[0]?.coverage.estimatedBasisMinor).toBe(0);
    expect(rows[0]?.basisMinor).toBe(0);
    expect(rows[0]?.gainMinor).toBe(20_000);
  });

  it("partitions the drawn sats into the three coverage populations", () => {
    const events = [
      makeAcquisition({
        id: "evt_known",
        occurredAt: T0,
        sats: 30_000,
        amountMinor: 3_000,
        settlementCurrency: "EUR",
      }),
      makeAcquisition({
        id: "evt_estimated",
        occurredAt: T0 + HOUR_MS,
        sats: 40_000,
        amountMinor: 4_000,
        settlementCurrency: "EUR",
        basisProvenance: "estimated",
      }),
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + 2 * HOUR_MS,
        sats: 30_000,
        amountMinor: null,
        settlementCurrency: "EUR",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 120_000,
        amountMinor: 30_000,
        settlementCurrency: "EUR",
      }),
    ];
    const prices = makePrices([[T0 + 10 * DAY_MS, 30_000]], "EUR");

    const rows = realisedPnl(events, prices, []);
    const row = rows[0];

    expect(row?.sats).toBe(120_000);
    expect(row?.unbackedSats).toBe(20_000);
    expect(row?.coverage).toEqual({
      knownSats: 30_000,
      estimatedSats: 40_000,
      unknownSats: 30_000,
      knownBasisMinor: 3_000,
      estimatedBasisMinor: 4_000,
    });
    expect(row?.basisMinor).toBe(7_000);
    expect(row?.gainMinor).toBe(23_000);
  });

  it("keeps a recorded zero basis inside the known total", () => {
    const events = [
      makeAcquisition({
        id: "evt_free",
        occurredAt: T0,
        sats: 10_000,
        amountMinor: 0,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 10_000,
        amountMinor: 5_000,
        settlementCurrency: "EUR",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.coverage.knownSats).toBe(10_000);
    expect(rows[0]?.coverage.knownBasisMinor).toBe(0);
    expect(rows[0]?.coverage.estimatedSats).toBe(0);
    expect(rows[0]?.gainMinor).toBe(5_000);
  });

  it("subtracts the known and estimated basis from the proceeds", () => {
    const events = [
      makeAcquisition({
        id: "evt_known",
        occurredAt: T0,
        sats: 50_000,
        amountMinor: 5_000,
        settlementCurrency: "EUR",
      }),
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + HOUR_MS,
        sats: 50_000,
        amountMinor: null,
        settlementCurrency: "EUR",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        amountMinor: 30_000,
        settlementCurrency: "EUR",
      }),
    ];
    const prices = makePrices(
      [
        [T0, 10_000],
        [T0 + HOUR_MS, 20_000],
        [T0 + DAY_MS, 20_000],
      ],
      "EUR",
    );

    const rows = realisedPnl(events, prices, []);

    expect(rows[0]?.coverage.knownBasisMinor).toBe(5_000);
    expect(rows[0]?.coverage.estimatedBasisMinor).toBe(1_000);
    expect(rows[0]?.basisMinor).toBe(6_000);
    expect(rows[0]?.gainMinor).toBe(24_000);
  });

  it("reports the sats a disposal could not back without inventing a lot", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 50_000,
        amountMinor: 5_000,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        amountMinor: 20_000,
        settlementCurrency: "EUR",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.sats).toBe(100_000);
    expect(rows[0]?.unbackedSats).toBe(50_000);
    expect(rows[0]?.coverage.knownSats).toBe(50_000);
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.gainMinor).toBe(15_000);
  });

  it("takes the basis provenance from the drawn lots, not the disposal", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
        basisProvenance: "estimated",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 7_000,
        settlementCurrency: "EUR",
        basisProvenance: "recorded",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.coverage.knownSats).toBe(0);
    expect(rows[0]?.coverage.estimatedSats).toBe(50_000);
    expect(rows[0]?.coverage.estimatedBasisMinor).toBe(5_000);
  });
});

describe("conversion into the display currency", () => {
  const eurUsd = (points: FxPoint[]): FxSeries => ({
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    points,
  });

  it("converts a USD-basis disposal into EUR at acquisition and disposal date rates", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0 + 4 * DAY_MS,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + 10 * DAY_MS,
        sats: 50_000,
        amountMinor: 15_000,
        settlementCurrency: "USD",
      }),
    ];
    const fx = eurUsd([
      { timestamp: T0 + 3 * DAY_MS, rate: 1.25 },
      { timestamp: T0 + 10 * DAY_MS, rate: 1.5 },
      { timestamp: T0 + 20 * DAY_MS, rate: 2 },
    ]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.proceedsMinor).toBe(10_000);
    expect(rows[0]?.basisMinor).toBe(4_000);
    expect(rows[0]?.gainMinor).toBe(6_000);
    expect(rows[0]?.currency).toBe("EUR");
    expect(rows[0]?.currenciesPresent).toEqual(["USD"]);
    expect(rows[0]?.coverage).toEqual({
      knownSats: 50_000,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 4_000,
      estimatedBasisMinor: 0,
    });
  });

  it("resolves a Saturday acquisition to Friday's published rate", () => {
    const friday = Date.UTC(2024, 0, 5, 12);
    const saturday = Date.UTC(2024, 0, 6, 12);
    const monday = Date.UTC(2024, 0, 8, 12);
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: saturday,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: monday,
        sats: 50_000,
        amountMinor: 15_000,
        settlementCurrency: "USD",
      }),
    ];
    const fx = eurUsd([
      { timestamp: Date.UTC(2024, 0, 4, 12), rate: 2 },
      { timestamp: friday, rate: 1.25 },
      { timestamp: monday, rate: 1.5 },
      { timestamp: Date.UTC(2024, 0, 10, 12), rate: 2.5 },
    ]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.basisMinor).toBe(4_000);
    expect(rows[0]?.proceedsMinor).toBe(10_000);
    expect(rows[0]?.gainMinor).toBe(6_000);
    expect(rows[0]?.currenciesPresent).toEqual(["USD"]);
  });

  it("keeps eventId, occurredAt, sats and unbackedSats identical to the pre-change reading", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 50_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        amountMinor: 15_000,
        settlementCurrency: "USD",
      }),
    ];
    const fx = eurUsd([
      { timestamp: T0, rate: 1.25 },
      { timestamp: T0 + DAY_MS, rate: 1.5 },
    ]);

    const converted = realisedPnl(events, eurPrices(), [], fx);
    const preChangeReading = realisedPnl(events, eurPrices(), []);

    expect(converted[0]?.eventId).toBe("evt_sale");
    expect(converted[0]?.occurredAt).toBe(T0 + DAY_MS);
    expect(converted[0]?.sats).toBe(100_000);
    expect(converted[0]?.unbackedSats).toBe(50_000);
    expect(preChangeReading[0]?.eventId).toBe("evt_sale");
    expect(preChangeReading[0]?.occurredAt).toBe(T0 + DAY_MS);
    expect(preChangeReading[0]?.sats).toBe(100_000);
    expect(preChangeReading[0]?.unbackedSats).toBe(50_000);
    expect(converted[0]?.proceedsMinor).toBe(10_000);
    expect(converted[0]?.basisMinor).toBe(8_000);
    expect(preChangeReading[0]?.gainMinor).toBeNull();
  });

  it("converts the basis of a mixed-currency log whose proceeds are in the display currency", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 6_000,
        settlementCurrency: "EUR",
      }),
    ];
    const fx = eurUsd([
      { timestamp: T0, rate: 1.25 },
      { timestamp: T0 + DAY_MS, rate: 1 },
    ]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.proceedsMinor).toBe(6_000);
    expect(rows[0]?.basisMinor).toBe(4_000);
    expect(rows[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
    expect(rows[0]?.currency).toBe("EUR");
    expect(rows[0]?.gainMinor).toBe(2_000);
  });

  it("keeps a recorded zero proceeds amount as a figure in a foreign currency", () => {
    const events = [
      makeAcquisition({
        id: "evt_eur",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 0,
        settlementCurrency: "USD",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.proceedsMinor).toBe(0);
    expect(rows[0]?.gainMinor).toBe(-5_000);
    expect(rows[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
  });

  it("withholds the gain when no FX rate is usable at the disposal date", () => {
    const events = [
      makeAcquisition({
        id: "evt_eur",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 6_000,
        settlementCurrency: "USD",
      }),
    ];
    const lateFx = eurUsd([{ timestamp: T0 + 2 * DAY_MS, rate: 1.1 }]);

    const rows = realisedPnl(events, eurPrices(), [], lateFx);
    const withoutFx = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.proceedsMinor).toBe(6_000);
    expect(rows[0]?.gainMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.currency).toBe("EUR");
    expect(rows[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
    expect(withoutFx[0]?.gainMinor).toBeNull();
    expect(withoutFx[0]?.proceedsMinor).toBe(6_000);
  });

  it("sends a foreign slice with no usable rate to unknown coverage", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 6_000,
        settlementCurrency: "EUR",
      }),
    ];
    const lateFx = eurUsd([{ timestamp: T0 + 2 * DAY_MS, rate: 1.1 }]);

    const rows = realisedPnl(events, eurPrices(), [], lateFx);

    expect(rows[0]?.coverage).toEqual({
      knownSats: 0,
      estimatedSats: 0,
      unknownSats: 50_000,
      knownBasisMinor: 0,
      estimatedBasisMinor: 0,
    });
    expect(rows[0]?.basisMinor).toBe(0);
    expect(rows[0]?.gainMinor).toBe(6_000);
    expect(rows[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
    expect(realisedPnl(events, eurPrices(), [])[0]?.coverage.unknownSats).toBe(
      50_000,
    );
  });

  it("keeps a recorded zero foreign basis known without a rate", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 0,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 6_000,
        settlementCurrency: "EUR",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.coverage.knownSats).toBe(50_000);
    expect(rows[0]?.coverage.knownBasisMinor).toBe(0);
    expect(rows[0]?.coverage.unknownSats).toBe(0);
    expect(rows[0]?.gainMinor).toBe(6_000);
  });

  it("never converts a stored estimated slice", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
        basisProvenance: "estimated",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 6_000,
        settlementCurrency: "EUR",
      }),
    ];
    const fx = eurUsd([{ timestamp: T0, rate: 1.25 }]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.coverage.estimatedBasisMinor).toBe(5_000);
    expect(rows[0]?.basisMinor).toBe(5_000);
    expect(rows[0]?.gainMinor).toBe(1_000);
    expect(rows[0]?.currenciesPresent).toEqual(["EUR"]);
  });

  it("shows the converted drawn basis of a no-proceeds row", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeOutflow({
        id: "evt_send",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
        pairingStatus: "unpaired",
      }),
    ];
    const fx = eurUsd([{ timestamp: T0, rate: 1.25 }]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.gainMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(4_000);
    expect(rows[0]?.unbackedSats).toBe(0);
    expect(rows[0]?.currency).toBe("EUR");
    expect(rows[0]?.currenciesPresent).toEqual(["USD"]);
  });

  it("shows the converted drawn basis of a paired fee tail", () => {
    const [outflow, inflow] = pair(
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + DAY_MS + HOUR_MS,
        sats: 99_500,
        settlementCurrency: "EUR",
      }),
    );
    const fx = eurUsd([{ timestamp: T0, rate: 1.25 }]);

    const rows = realisedPnl(
      [
        makeAcquisition({
          id: "evt_usd",
          occurredAt: T0,
          sats: 100_000,
          amountMinor: 10_000,
          settlementCurrency: "USD",
        }),
        outflow,
        inflow,
      ],
      eurPrices(),
      [],
      fx,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_out");
    expect(rows[0]?.sats).toBe(500);
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.gainMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(40);
    expect(rows[0]?.currenciesPresent).toEqual(["USD"]);
  });

  it("shows the converted drawn basis of a disposed outflow", () => {
    const events = [
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0,
        sats: 200_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeOutflow({
        id: "evt_declared",
        occurredAt: T0 + DAY_MS,
        sats: 100_000,
        feeSats: 500,
        settlementCurrency: "EUR",
        pairingStatus: "disposed",
      }),
    ];
    const fx = eurUsd([{ timestamp: T0, rate: 1.25 }]);

    const rows = realisedPnl(events, eurPrices(), [], fx);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe("evt_declared");
    expect(rows[0]?.proceedsMinor).toBeNull();
    expect(rows[0]?.gainMinor).toBeNull();
    expect(rows[0]?.basisMinor).toBe(4_000);
    expect(rows[0]?.unbackedSats).toBe(0);
    expect(rows[0]?.currenciesPresent).toEqual(["USD"]);
  });

  it("strikes a disposal whose lots share its currency in a mixed log", () => {
    const events = [
      makeAcquisition({
        id: "evt_eur",
        occurredAt: T0,
        sats: 100_000,
        amountMinor: 10_000,
        settlementCurrency: "EUR",
      }),
      makeAcquisition({
        id: "evt_usd",
        occurredAt: T0 + HOUR_MS,
        sats: 100_000,
        amountMinor: 20_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sale",
        occurredAt: T0 + DAY_MS,
        sats: 50_000,
        amountMinor: 7_000,
        settlementCurrency: "EUR",
      }),
    ];

    const rows = realisedPnl(events, eurPrices(), []);

    expect(rows[0]?.currenciesPresent).toEqual(["EUR"]);
    expect(rows[0]?.gainMinor).toBe(2_000);
  });
});
