import { describe, expect, it } from "vitest";
import type { Source } from "../contract";
import { groupLedgerEvents, type TransferGroup } from "../ledger";
import {
  makeAcquisition,
  makeDisposal,
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makePrices } from "../test/prices";
import { makeReconciliationRecord } from "../test/reconciliation";
import { composePortfolio, type PortfolioInputs } from "./composition";
import type { StatementLagExclusion } from "./statement-lag";

const HEAD = 5_000;

const prices = () =>
  makePrices([
    [1_000, 30_000],
    [HEAD, 60_000],
  ]);

const source = (overrides: Partial<Source> = {}): Source => ({
  id: "src_strike",
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
  createdAt: 1_000,
  updatedAt: 1_000,
  ...overrides,
});

const compose = (inputs: PortfolioInputs) => {
  return composePortfolio(inputs);
};

const storedSources = (): Source[] => [
  source(),
  source({ id: "src_cold", kind: "wallet", label: "Cold storage" }),
];

const mainLog = () => [
  makeAcquisition({
    id: "evt_buy_a",
    occurredAt: 1_000,
    sats: 1_000_000,
    amountMinor: 20_000,
    sourceId: "src_strike",
    sourceLabel: "Old Strike",
  }),
  makeAcquisition({
    id: "evt_buy_b",
    occurredAt: 1_500,
    sats: 500_000,
    amountMinor: 15_000,
    sourceId: "src_cold",
    sourceLabel: "Cold storage",
  }),
  makeAcquisition({
    id: "evt_buy_stale",
    occurredAt: 2_000,
    sats: 300_000,
    amountMinor: 9_000,
    sourceId: "src_gone",
    sourceLabel: "Removed account",
  }),
  makeAcquisition({
    id: "evt_buy_null",
    occurredAt: 2_500,
    sats: 200_000,
    amountMinor: 6_000,
    sourceId: null,
    sourceLabel: null,
  }),
  makeUnknownBasisAcquisition({
    id: "evt_unpriced",
    occurredAt: 3_000,
    sats: 400_000,
    amountMinor: null,
    sourceId: "src_strike",
    sourceLabel: "Old Strike",
  }),
  makeAcquisition({
    id: "evt_buy_estimated",
    occurredAt: 3_500,
    sats: 100_000,
    amountMinor: 3_000,
    basisProvenance: "estimated",
    sourceId: "src_cold",
    sourceLabel: null,
  }),
  makeOutflow({
    id: "evt_out_pending",
    occurredAt: 4_000,
    sats: 250_000,
    sourceId: "src_strike",
    pairingStatus: "pending",
  }),
];

describe("composePortfolio", () => {
  it("gives every open lot exactly one row, valued at the head rate", () => {
    const { breakdown, warnings } = compose({
      events: mainLog(),
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 600_000,
        valueMinor: 36_000,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_400_000,
        valueMinor: 84_000,
        currency: "USD",
        unknownBasisSats: 400_000,
        unknownBasisValueMinor: 24_000,
        unknownBasisOriginEventIds: ["evt_unpriced"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownSource",
        sourceId: null,
        label: null,
        sats: 200_000,
        valueMinor: 12_000,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Removed account",
        sats: 300_000,
        valueMinor: 18_000,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([
      {
        id: "unknown-basis",
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        count: 1,
        sats: null,
        checkedAt: null,
      },
      {
        id: "pending-outflow",
        kind: "pendingOutflow",
        sourceId: null,
        label: null,
        count: 1,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("sums the rows to the sats the open lots hold", () => {
    const composition = compose({
      events: mainLog(),
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(
      composition.breakdown.reduce((total, row) => total + row.sats, 0),
    ).toBe(2_500_000);
  });

  it("gives a basis-less-only source its own row with the portion equal to its total", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_unpriced",
          occurredAt: 1_000,
          sats: 700,
          amountMinor: null,
          sourceId: "src_cold",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: [
        source({ id: "src_cold", kind: "wallet", label: "Cold storage" }),
      ],
    });

    expect(breakdown).toEqual([
      {
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 700,
        valueMinor: 42,
        currency: "USD",
        unknownBasisSats: 700,
        unknownBasisValueMinor: 42,
        unknownBasisOriginEventIds: ["evt_unpriced"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toHaveLength(1);
  });

  it("keeps an estimated lot's recorded basis in its source row", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_estimated",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 3_000,
          basisProvenance: "estimated",
          sourceId: "src_cold",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: [
        source({ id: "src_cold", kind: "wallet", label: "Cold storage" }),
      ],
    });

    expect(breakdown).toEqual([
      {
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("takes the store's label over the lot's remembered one", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: "src_strike",
          sourceLabel: "The exchange",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown.map((row) => row.label)).toEqual(["Strike"]);
  });

  it("joins a stored source's basis-less inflow to its row as portion", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
          sourceId: "src_strike",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 2_000,
          sats: 400,
          sourceId: "src_strike",
          pairingStatus: "pending",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_400,
        valueMinor: 84,
        currency: "USD",
        unknownBasisSats: 400,
        unknownBasisValueMinor: 24,
        unknownBasisOriginEventIds: ["evt_in"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("leaves the unknown-basis row out when every lot records a basis", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown.map((row) => row.kind)).toEqual(["strike"]);
  });

  it("reads the newer remembered label of a source the store no longer holds", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_old",
          occurredAt: 1_000,
          sats: 200,
          sourceId: "src_gone",
          sourceLabel: "Alpha",
        }),
        makeAcquisition({
          id: "evt_new",
          occurredAt: 2_000,
          sats: 300,
          sourceId: "src_gone",
          sourceLabel: "Beta",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Beta",
        sats: 500,
        valueMinor: 30,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("takes the earliest remembered label when the acquisition times tie", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_alpha",
          occurredAt: 1_000,
          sats: 200,
          sourceId: "src_gone",
          sourceLabel: "First",
        }),
        makeAcquisition({
          id: "evt_beta",
          occurredAt: 1_000,
          sats: 300,
          sourceId: "src_gone",
          sourceLabel: "Second",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown.map((row) => row.label)).toEqual(["First"]);
  });

  it("stops the rows at the head price point", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: "src_strike",
        }),
        makeAcquisition({
          id: "evt_late",
          occurredAt: HEAD + 1,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("emits no row without a usable price point but still warns", () => {
    const unpriced = makePrices([]);
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_unpriced",
          occurredAt: 1_000,
          amountMinor: null,
          sourceId: "src_cold",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          pairingStatus: "pending",
          sourceId: "src_strike",
        }),
      ],
      prices: unpriced,
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([]);
    expect(warnings.map((warning) => warning.kind)).toEqual([
      "unknownBasis",
      "pendingOutflow",
    ]);
  });

  it("counts every lot with no recorded basis once", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_one",
          occurredAt: 1_000,
          amountMinor: null,
          sourceId: "src_cold",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_two",
          occurredAt: 2_000,
          amountMinor: null,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 1_000,
        unknownBasisValueMinor: 60,
        unknownBasisOriginEventIds: ["evt_one"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 1_000,
        unknownBasisValueMinor: 60,
        unknownBasisOriginEventIds: ["evt_two"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([
      {
        id: "unknown-basis",
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        count: 2,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("counts a recorded zero basis as basis-known", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeAcquisition({
          id: "evt_zero",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 0,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("keeps sourceless basis-less lots in one residual row", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_null",
          occurredAt: 1_000,
          sats: 400,
          amountMinor: null,
          sourceId: null,
          sourceLabel: null,
        }),
        makeUnknownBasisAcquisition({
          id: "evt_stale",
          occurredAt: 2_000,
          sats: 300,
          amountMinor: null,
          sourceId: "src_gone",
          sourceLabel: "Removed account",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        sats: 700,
        valueMinor: 42,
        currency: "USD",
        unknownBasisSats: 700,
        unknownBasisValueMinor: 42,
        unknownBasisOriginEventIds: ["evt_null", "evt_stale"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings).toEqual([
      {
        id: "unknown-basis",
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        count: 2,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("keeps a priced basis-less lot in its source's portion", () => {
    const { breakdown, warnings } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_priced",
          occurredAt: 2_000,
          sats: 1_000,
          amountMinor: null,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000,
        valueMinor: 60,
        currency: "USD",
        unknownBasisSats: 1_000,
        unknownBasisValueMinor: 60,
        unknownBasisOriginEventIds: ["evt_priced"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(warnings.map((warning) => warning.kind)).toEqual(["unknownBasis"]);
  });

  it("drops the unknown-basis warning once the receipt's basis is recorded", () => {
    const receipt = (amountMinor: number | null) =>
      makeUnknownBasisAcquisition({
        id: "evt_unpriced",
        occurredAt: 1_000,
        amountMinor,
        sourceId: "src_cold",
      });

    const unpriced = compose({
      events: [receipt(null)],
      prices: prices(),
      groups: [],
      sources: [],
    });
    const priced = compose({
      events: [receipt(3_000)],
      prices: prices(),
      groups: [],
      sources: [],
    });

    expect(unpriced.warnings.map((warning) => warning.kind)).toEqual([
      "unknownBasis",
    ]);
    expect(priced.warnings).toEqual([]);
  });

  it("counts the pending outflows the walk sums and no others", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: 500,
        sats: 300_000,
        sourceId: "src_strike",
      }),
      makeOutflow({
        id: "evt_out_pending",
        occurredAt: 1_000,
        sats: 400,
        sourceId: "src_strike",
        pairingStatus: "pending",
      }),
      makeOutflow({
        id: "evt_out_broken",
        occurredAt: 1_500,
        sats: 300,
        sourceId: "src_strike",
        pairingStatus: "paired",
        pairedEventId: "evt_missing",
      }),
      makeOutflow({
        id: "evt_out_unpaired",
        occurredAt: 2_000,
        sats: 200,
        sourceId: "src_strike",
        pairingStatus: "unpaired",
      }),
      makeOutflow({
        id: "evt_out_dismissed",
        occurredAt: 2_250,
        sats: 250,
        sourceId: "src_strike",
        pairingStatus: "dismissed",
      }),
      makeOutflow({
        id: "evt_out_disposed",
        occurredAt: 2_400,
        sats: 240,
        sourceId: "src_strike",
        pairingStatus: "disposed",
      }),
      makeOutflow({
        id: "evt_group_out",
        occurredAt: 2_500,
        sats: 300,
        sourceId: "src_strike",
        pairingStatus: "pending",
      }),
      makeInflow({
        id: "evt_group_in",
        occurredAt: 2_600,
        sats: 300,
        sourceId: "src_cold",
        pairingStatus: "pending",
      }),
    ];
    const grouped = groupLedgerEvents({
      events,
      groups: [],
      outflowIds: ["evt_group_out"],
      inflowIds: ["evt_group_in"],
      now: 9_000,
    });

    if (grouped.outcome !== "written") {
      throw new Error("the group fixture must be accepted");
    }

    const groups: TransferGroup[] = [grouped.group];
    const { warnings, pendingOutflowEventIds } = compose({
      events: grouped.events,
      prices: prices(),
      groups,
      sources: storedSources(),
    });

    expect(warnings).toEqual([
      {
        id: "pending-outflow",
        kind: "pendingOutflow",
        sourceId: null,
        label: null,
        count: 3,
        sats: null,
        checkedAt: null,
      },
    ]);
    expect(pendingOutflowEventIds).toEqual([
      "evt_out_pending",
      "evt_out_broken",
      "evt_out_dismissed",
    ]);
  });

  it("counts a dismissed outflow once in the pending-outflow warning", () => {
    const { warnings } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 500,
          sats: 300_000,
          sourceId: "src_strike",
        }),
        makeOutflow({
          id: "evt_out_dismissed",
          occurredAt: 1_000,
          sats: 400,
          sourceId: "src_strike",
          pairingStatus: "dismissed",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(warnings).toEqual([
      {
        id: "pending-outflow",
        kind: "pendingOutflow",
        sourceId: null,
        label: null,
        count: 1,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("leaves the pending-outflow warning out when the walk reads none", () => {
    const { warnings } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: "src_strike",
        }),
        makeOutflow({
          id: "evt_out_unpaired",
          occurredAt: 2_000,
          sats: 200,
          sourceId: "src_strike",
          pairingStatus: "unpaired",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(warnings).toEqual([]);
  });

  it("values every row at the display currency's head rate and sums to the headline", () => {
    const { breakdown } = composePortfolio({
      events: [
        makeAcquisition({
          id: "evt_eur_buy",
          occurredAt: 1_000,
          sats: 100_000,
          amountMinor: 5_000,
          settlementCurrency: "EUR",
          sourceId: "src_eur",
          sourceLabel: "Euro account",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_eur_unpriced",
          occurredAt: 1_500,
          sats: 50_000,
          amountMinor: null,
          settlementCurrency: "EUR",
          sourceId: "src_eur",
          sourceLabel: "Euro account",
        }),
        makeAcquisition({
          id: "evt_usd_buy",
          occurredAt: 2_000,
          sats: 200_000,
          amountMinor: 12_000,
          settlementCurrency: "USD",
          sourceId: "src_usd",
          sourceLabel: "Cold storage",
        }),
        makeAcquisition({
          id: "evt_stale_buy",
          occurredAt: 2_500,
          sats: 10_000,
          amountMinor: 600,
          settlementCurrency: "USD",
          sourceId: "src_gone",
          sourceLabel: "Removed account",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_residual",
          occurredAt: 3_000,
          sats: 20_000,
          amountMinor: null,
          settlementCurrency: "USD",
          sourceId: null,
          sourceLabel: null,
        }),
      ],
      prices: makePrices([
        [1_000, 40_000],
        [HEAD, 60_000],
      ]),
      groups: [],
      sources: [
        source({ id: "src_eur", kind: "strike", label: "Euro account" }),
        source({ id: "src_usd", kind: "wallet", label: "Cold storage" }),
      ],
      reconciliations: [
        makeReconciliationRecord({
          stacks: [
            { name: "Stack A", sats: 25_000 },
            { name: "Stack B", sats: 15_000 },
          ],
        }),
        makeReconciliationRecord({
          sourceId: "src_gone",
          currentSats: 777_000,
        }),
      ],
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_eur",
        label: "Euro account",
        currency: "USD",
        sats: 150_000,
        valueMinor: 9_000,
        unknownBasisSats: 50_000,
        unknownBasisValueMinor: 3_000,
        unknownBasisOriginEventIds: ["evt_eur_unpriced"],
        uncountedSats: 0,
        observedSats: 140_000,
        checkedAt: 4_500,
      },
      {
        kind: "wallet",
        sourceId: "src_usd",
        label: "Cold storage",
        currency: "USD",
        sats: 200_000,
        valueMinor: 12_000,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Removed account",
        currency: "USD",
        sats: 10_000,
        valueMinor: 600,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        currency: "USD",
        sats: 20_000,
        valueMinor: 1_200,
        unknownBasisSats: 20_000,
        unknownBasisValueMinor: 1_200,
        unknownBasisOriginEventIds: ["evt_residual"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(380_000);
    expect(breakdown.reduce((total, row) => total + row.valueMinor, 0)).toBe(
      22_800,
    );
    expect(
      breakdown.reduce((total, row) => total + (row.observedSats ?? 0), 0),
    ).toBe(140_000);
  });

  it("strikes a two-currency source's row in the prices' currency", () => {
    const { breakdown } = composePortfolio({
      events: [
        makeAcquisition({
          id: "evt_eur_leg",
          occurredAt: 1_000,
          sats: 100_000,
          settlementCurrency: "EUR",
          sourceId: "src_mix",
        }),
        makeAcquisition({
          id: "evt_usd_leg",
          occurredAt: 2_000,
          sats: 100_000,
          settlementCurrency: "USD",
          sourceId: "src_mix",
        }),
      ],
      prices: makePrices(
        [
          [1_000, 33_000],
          [HEAD, 50_000],
        ],
        "EUR",
      ),
      groups: [],
      sources: [source({ id: "src_mix", label: "Mixed account" })],
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_mix",
        label: "Mixed account",
        currency: "EUR",
        sats: 200_000,
        valueMinor: 10_000,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("falls back to the preference for a source naming an unsupported currency", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_gbp_buy",
          occurredAt: 1_000,
          sats: 100_000,
          settlementCurrency: "GBP",
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        currency: "USD",
        sats: 100_000,
        valueMinor: 6_000,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("strikes every row at the headline series regardless of recorded currency", () => {
    const { breakdown } = composePortfolio({
      events: [
        makeAcquisition({
          id: "evt_eur_buy",
          occurredAt: 1_000,
          sats: 100_000,
          amountMinor: 5_000,
          settlementCurrency: "EUR",
          sourceId: "src_eur",
          sourceLabel: "Euro account",
        }),
        makeAcquisition({
          id: "evt_stale_buy",
          occurredAt: 2_500,
          sats: 10_000,
          amountMinor: 600,
          settlementCurrency: "USD",
          sourceId: "src_gone",
          sourceLabel: "Removed account",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: [source({ id: "src_eur", label: "Euro account" })],
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_eur",
        label: "Euro account",
        currency: "USD",
        sats: 100_000,
        valueMinor: 6_000,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Removed account",
        currency: "USD",
        sats: 10_000,
        valueMinor: 600,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("keeps each source's row to its own lots after an unpaired outflow at another source", () => {
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy_strike",
          occurredAt: 1_000,
          sats: 100_000,
          amountMinor: 5_000,
          sourceId: "src_strike",
        }),
        makeAcquisition({
          id: "evt_buy_cold",
          occurredAt: 1_500,
          sats: 200_000,
          amountMinor: 10_000,
          sourceId: "src_cold",
          sourceLabel: "Cold storage",
          externalId: "cold_buy",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 150_000,
          sourceId: "src_strike",
          pairingStatus: "unpaired",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown.map((row) => [row.sourceId, row.sats])).toEqual([
      ["src_cold", 200_000],
    ]);
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(200_000);
  });

  it("headline lots apply an exclusion checked after the head price timestamp", () => {
    const exclusion: StatementLagExclusion = {
      sourceId: "src_strike",
      sats: 700_000,
      checkedAt: HEAD + 1_000,
      ledgerSats: 1_200_000,
      statementLandedAt: [],
    };
    const { breakdown } = compose({
      events: [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000_000,
          amountMinor: 20_000,
          sourceId: "src_strike",
        }),
        makeAcquisition({
          id: "evt_buy_between_head_and_check",
          occurredAt: HEAD + 500,
          sats: 200_000,
          amountMinor: 4_000,
          sourceId: "src_strike",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
      statementLagExclusions: [exclusion],
    });

    expect(breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 500_000,
        valueMinor: 30_000,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 700_000,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(500_000);
    expect(breakdown.reduce((total, row) => total + row.valueMinor, 0)).toBe(
      30_000,
    );
  });

  it("emits no row without a usable price point in the display currency", () => {
    const { breakdown, warnings } = composePortfolio({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_eur_unpriced",
          occurredAt: 1_000,
          sats: 100_000,
          amountMinor: null,
          settlementCurrency: "EUR",
          sourceId: "src_eur",
        }),
      ],
      prices: makePrices([]),
      groups: [],
      sources: [source({ id: "src_eur", label: "Euro account" })],
    });

    expect(breakdown).toEqual([]);
    expect(warnings.map((warning) => warning.kind)).toEqual(["unknownBasis"]);
  });

  it("holds the origin ids of a source's basis-less portion in walk order", () => {
    const { breakdown } = compose({
      events: [
        makeUnknownBasisAcquisition({
          id: "evt_early_null",
          occurredAt: 500,
          sats: 1_000,
          amountMinor: null,
          sourceId: "src_strike",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_null_a",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: null,
          sourceId: "src_strike",
        }),
        makeAcquisition({
          id: "evt_zero",
          occurredAt: 1_500,
          sats: 1_000,
          amountMinor: 0,
          sourceId: "src_strike",
        }),
        makeAcquisition({
          id: "evt_estimated",
          occurredAt: 2_000,
          sats: 1_000,
          amountMinor: 3_000,
          basisProvenance: "estimated",
          sourceId: "src_strike",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_null_b",
          occurredAt: 2_500,
          sats: 1_000,
          amountMinor: null,
          sourceId: "src_strike",
        }),
        makeUnknownBasisAcquisition({
          id: "evt_closed",
          occurredAt: 1_200,
          sats: 400,
          amountMinor: null,
          sourceId: "src_cold",
        }),
        makeDisposal({
          id: "evt_sale_closed",
          occurredAt: 2_600,
          sats: 400,
          amountMinor: 1_200,
          sourceId: "src_cold",
        }),
      ],
      prices: prices(),
      groups: [],
      sources: storedSources(),
    });

    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]?.unknownBasisSats).toBe(3_000);
    expect(breakdown[0]?.unknownBasisOriginEventIds).toEqual([
      "evt_early_null",
      "evt_null_a",
      "evt_null_b",
    ]);
    expect(
      breakdown.flatMap((row) => row.unknownBasisOriginEventIds),
    ).not.toContain("evt_closed");
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(5_000);
  });
});
