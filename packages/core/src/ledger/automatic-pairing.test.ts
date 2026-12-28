import { describe, expect, it } from "vitest";
import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import {
  produceAutomaticPairing,
  readMovement,
  type TransferGroup,
} from "./index";

const makeTransferOut = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "out",
  type: "selfTransferOut",
  occurredAt: 1_000,
  updatedAt: 1_000,
  settlementCurrency: "EUR",
  sats: 1_000_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "external-out",
  txid: "aa".repeat(32),
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeTransferIn = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  ...makeTransferOut({ id: "in", externalId: "external-in" }),
  type: "selfTransferIn",
  ...overrides,
});

const makeAcquisition = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  id: "acquisition",
  type: "acquisition",
  occurredAt: 1_000,
  updatedAt: 1_000,
  settlementCurrency: "EUR",
  sats: 1_000_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: 100,
  basisProvenance: "recorded",
  classification: null,
  ...overrides,
});

const makeDisposal = (
  overrides: Partial<DisposalEvent> = {},
): DisposalEvent => ({
  id: "disposal",
  type: "disposal",
  occurredAt: 1_000,
  updatedAt: 1_000,
  settlementCurrency: "EUR",
  sats: 1_000_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: 100,
  basisProvenance: "recorded",
  ...overrides,
});

const makeUnknownBasis = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: "unknown",
  type: "unknownBasisAcquisition",
  occurredAt: 1_000,
  updatedAt: 1_000,
  settlementCurrency: "EUR",
  sats: 1_000_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

const groupOf = (outflowEventIds: string[], inflowEventIds: string[]) =>
  ({
    id: "group_1",
    createdAt: 1,
    updatedAt: 1,
    outflowEventIds,
    inflowEventIds,
    redecidedInflowIds: [],
  }) satisfies TransferGroup;

const txidOf = (label: string): string => label.repeat(64).slice(0, 64);

describe("produceAutomaticPairing", () => {
  it("pairs a unique pending outflow and inflow with equal non-null txid", () => {
    const outflow = makeTransferOut({
      id: "out",
      txid: txidOf("a"),
      occurredAt: 1_000,
      sats: 1_000_000,
    });
    const inflow = makeTransferIn({
      id: "in",
      txid: txidOf("a"),
      occurredAt: 1_000 + 86_400_000 * 30,
      sats: 900_000,
    });

    const updates = produceAutomaticPairing({
      events: [outflow, inflow],
      groups: [],
      now: 42,
    });

    expect(updates).toHaveLength(2);
    expect(updates).toEqual([
      {
        ...outflow,
        pairingStatus: "paired",
        pairedEventId: "in",
        updatedAt: 42,
      },
      {
        ...inflow,
        pairingStatus: "paired",
        pairedEventId: "out",
        updatedAt: 42,
      },
    ]);
    expect(updates[0]?.id).toBe("out");
    expect(updates[1]?.id).toBe("in");
  });

  it("leaves unequal non-null hashes pending", () => {
    const events = [
      makeTransferOut({ id: "out", txid: txidOf("a") }),
      makeTransferIn({ id: "in", txid: txidOf("b") }),
    ];

    expect(produceAutomaticPairing({ events, groups: [], now: 42 })).toEqual(
      [],
    );
  });

  it("leaves a null hash on either side pending", () => {
    const cases: readonly [SelfTransferOutEvent, SelfTransferInEvent][] = [
      [
        makeTransferOut({ id: "out", txid: null }),
        makeTransferIn({ id: "in", txid: txidOf("a") }),
      ],
      [
        makeTransferOut({ id: "out", txid: txidOf("a") }),
        makeTransferIn({ id: "in", txid: null }),
      ],
      [
        makeTransferOut({ id: "out", txid: null }),
        makeTransferIn({ id: "in", txid: null }),
      ],
    ];

    for (const events of cases) {
      expect(produceAutomaticPairing({ events, groups: [], now: 42 })).toEqual(
        [],
      );
    }
  });

  it("pairs across source kinds and directions with no wallet source", () => {
    const cases = [
      { hash: txidOf("1"), outSource: "src_strike", inSource: "src_wallet" },
      { hash: txidOf("2"), outSource: "src_wallet", inSource: "src_coinbase" },
      { hash: txidOf("3"), outSource: "src_strike", inSource: "src_coinbase" },
      { hash: txidOf("4"), outSource: null, inSource: null },
    ] as const;

    for (const { hash, outSource, inSource } of cases) {
      const outflow = makeTransferOut({
        id: `out_${hash.slice(0, 1)}`,
        txid: hash,
        sourceId: outSource,
        sourceLabel: outSource,
      });
      const inflow = makeTransferIn({
        id: `in_${hash.slice(0, 1)}`,
        txid: hash,
        sourceId: inSource,
        sourceLabel: inSource,
      });

      const updates = produceAutomaticPairing({
        events: [inflow, outflow],
        groups: [],
        now: 77,
      });

      expect(updates).toHaveLength(2);
      expect(updates.find((event) => event.id === outflow.id)).toMatchObject({
        pairingStatus: "paired",
        pairedEventId: inflow.id,
        updatedAt: 77,
      });
      expect(updates.find((event) => event.id === inflow.id)).toMatchObject({
        pairingStatus: "paired",
        pairedEventId: outflow.id,
        updatedAt: 77,
      });
    }
  });

  it("preserves every other field and never mutates its inputs", () => {
    const outflow = makeTransferOut({
      id: "out_full",
      occurredAt: 111,
      updatedAt: 222,
      settlementCurrency: "USD",
      sats: 2_500_000,
      feeSats: 5_000,
      description: "to cold storage",
      note: "first leg",
      sourceId: "src_exchange",
      sourceLabel: "Exchange export",
      counterparty: "Cold storage",
      externalId: "ext-1",
      txid: txidOf("c"),
    });
    const inflow = makeTransferIn({
      id: "in_full",
      occurredAt: 333,
      updatedAt: 444,
      settlementCurrency: "USD",
      sats: 2_400_000,
      feeSats: 1_000,
      description: "from exchange",
      note: "second leg",
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
      counterparty: "Exchange",
      externalId: "ext-2",
      txid: txidOf("c"),
    });
    const events: LedgerEvent[] = [outflow, inflow];
    const before = structuredClone(events);
    const groups: TransferGroup[] = [];

    const updates = produceAutomaticPairing({ events, groups, now: 999 });

    expect(updates).toEqual([
      {
        ...outflow,
        pairingStatus: "paired",
        pairedEventId: inflow.id,
        updatedAt: 999,
      },
      {
        ...inflow,
        pairingStatus: "paired",
        pairedEventId: outflow.id,
        updatedAt: 999,
      },
    ]);
    expect(events).toEqual(before);
    expect(groups).toEqual([]);
  });

  it("leaves every candidate pending when a hash is ambiguous on either side", () => {
    const hash = txidOf("d");
    const ambiguousOutflows = [
      makeTransferOut({ id: "out_a", txid: hash }),
      makeTransferOut({ id: "out_b", txid: hash, occurredAt: 2_000 }),
      makeTransferIn({ id: "in_unique", txid: hash }),
    ];
    const ambiguousInflows = [
      makeTransferOut({ id: "out_unique", txid: hash }),
      makeTransferIn({ id: "in_a", txid: hash }),
      makeTransferIn({ id: "in_b", txid: hash, occurredAt: 2_000 }),
    ];

    expect(
      produceAutomaticPairing({
        events: ambiguousOutflows,
        groups: [],
        now: 42,
      }),
    ).toEqual([]);
    expect(
      produceAutomaticPairing({
        events: ambiguousInflows,
        groups: [],
        now: 42,
      }),
    ).toEqual([]);
  });

  it("pairs a unique hash beside an ambiguous one without partial pairing", () => {
    const ambiguous = txidOf("e");
    const unique = txidOf("f");
    const events = [
      makeTransferOut({ id: "ambiguous_out", txid: ambiguous }),
      makeTransferOut({
        id: "ambiguous_out_two",
        txid: ambiguous,
        occurredAt: 2_000,
      }),
      makeTransferIn({ id: "ambiguous_in", txid: ambiguous }),
      makeTransferOut({ id: "unique_out", txid: unique }),
      makeTransferIn({ id: "unique_in", txid: unique }),
    ];

    const updates = produceAutomaticPairing({ events, groups: [], now: 5 });

    expect(updates.map((event) => event.id).sort()).toEqual([
      "unique_in",
      "unique_out",
    ]);
  });

  it("refuses a movement whose inflow exceeds the outflow net of the elected fee", () => {
    const hash = txidOf("9");
    const outflow = makeTransferOut({
      id: "out",
      txid: hash,
      sats: 1_000,
      feeSats: 10,
    });
    const excessInflow = makeTransferIn({
      id: "in_excess",
      txid: hash,
      sats: 991,
    });

    expect(readMovement([outflow, excessInflow]).outcome).toBe("refused");
    expect(
      produceAutomaticPairing({
        events: [outflow, excessInflow],
        groups: [],
        now: 42,
      }),
    ).toEqual([]);
  });

  it("accepts an equality and a shortfall under the elected fee", () => {
    const equalityHash = txidOf("7");
    const shortfallHash = txidOf("8");
    const equalityOut = makeTransferOut({
      id: "equality_out",
      txid: equalityHash,
      sats: 1_000,
      feeSats: 10,
    });
    const equalityIn = makeTransferIn({
      id: "equality_in",
      txid: equalityHash,
      sats: 990,
    });
    const shortfallOut = makeTransferOut({
      id: "shortfall_out",
      txid: shortfallHash,
      sats: 1_000,
      feeSats: 10,
    });
    const shortfallIn = makeTransferIn({
      id: "shortfall_in",
      txid: shortfallHash,
      sats: 900,
    });

    expect(readMovement([shortfallOut, shortfallIn])).toMatchObject({
      outcome: "accepted",
      unplacedSats: 90,
    });

    const updates = produceAutomaticPairing({
      events: [equalityOut, equalityIn, shortfallOut, shortfallIn],
      groups: [],
      now: 42,
    });

    expect(updates).toHaveLength(4);
    expect(updates.map((event) => event.id).sort()).toEqual([
      "equality_in",
      "equality_out",
      "shortfall_in",
      "shortfall_out",
    ]);
  });

  it("never touches sealed verdicts or an already recorded counterpart", () => {
    const cases: readonly [
      string,
      SelfTransferOutEvent,
      SelfTransferInEvent,
    ][] = [
      [
        "unpaired",
        makeTransferOut({
          id: "out_unpaired",
          txid: txidOf("1"),
          pairingStatus: "unpaired",
        }),
        makeTransferIn({ id: "in_unpaired", txid: txidOf("1") }),
      ],
      [
        "dismissed",
        makeTransferOut({
          id: "out_dismissed",
          txid: txidOf("2"),
          pairingStatus: "dismissed",
        }),
        makeTransferIn({ id: "in_dismissed", txid: txidOf("2") }),
      ],
      [
        "disposed",
        makeTransferOut({
          id: "out_disposed",
          txid: txidOf("3"),
          pairingStatus: "disposed",
        }),
        makeTransferIn({ id: "in_disposed", txid: txidOf("3") }),
      ],
      [
        "paired",
        makeTransferOut({
          id: "out_paired",
          txid: txidOf("4"),
          pairingStatus: "paired",
          pairedEventId: "someone",
        }),
        makeTransferIn({ id: "in_paired", txid: txidOf("4") }),
      ],
      [
        "sealed inflow",
        makeTransferOut({ id: "out_sealed_in", txid: txidOf("5") }),
        makeTransferIn({
          id: "in_sealed",
          txid: txidOf("5"),
          pairingStatus: "unpaired",
        }),
      ],
      [
        "non-null pairedEventId",
        makeTransferOut({
          id: "out_linked",
          txid: txidOf("6"),
          pairedEventId: "other",
        }),
        makeTransferIn({ id: "in_linked", txid: txidOf("6") }),
      ],
    ];

    for (const [, outflow, inflow] of cases) {
      expect(
        produceAutomaticPairing({
          events: [outflow, inflow],
          groups: [],
          now: 42,
        }),
      ).toEqual([]);
    }
  });

  it("leaves group-claimed events untouched", () => {
    const hash = txidOf("a");
    const claimedOut = makeTransferOut({ id: "claimed_out", txid: hash });
    const claimedIn = makeTransferIn({ id: "claimed_in", txid: hash });
    const group = groupOf(["claimed_out"], ["claimed_in"]);

    expect(
      produceAutomaticPairing({
        events: [claimedOut, claimedIn],
        groups: [group],
        now: 42,
      }),
    ).toEqual([]);
  });

  it("never modifies non-transfer events carrying the same hash", () => {
    const hash = txidOf("b");
    const acquisition = makeAcquisition({
      id: "acquisition",
      txid: hash,
    });
    const disposal = makeDisposal({ id: "disposal", txid: hash });
    const unknown = makeUnknownBasis({ id: "unknown", txid: hash });
    const outflow = makeTransferOut({ id: "out", txid: hash });
    const inflow = makeTransferIn({ id: "in", txid: hash });

    const updates = produceAutomaticPairing({
      events: [acquisition, disposal, unknown, outflow, inflow],
      groups: [],
      now: 42,
    });

    expect(updates.map((event) => event.id).sort()).toEqual(["in", "out"]);
  });

  it("returns no updates when there are no events", () => {
    expect(produceAutomaticPairing({ events: [], groups: [], now: 1 })).toEqual(
      [],
    );
  });
});
