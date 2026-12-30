import { describe, expect, it, vi } from "vitest";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
} from "../fixtures";
import { pairLedgerEvents } from "../ledger";
import {
  makeAcquisition,
  makeDisposal,
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makeLotFixture as lot } from "../test/lots";
import { makeRandomLog, shuffled } from "../test/random-log";
import { deriveWalletChains, validateDescriptor } from "../wallet";
import { computeLots } from "./compute-lots";
import { FIFO_LOT_STRATEGY, type LotStrategy, type Lots } from "./index";

const emptyLots = (): Lots => ({
  lots: [],
  totalBasisMinor: 0,
  unknownBasisSats: 0,
  pendingOutflowSats: 0,
  pendingOutflowEventIds: [],
  brokenPairEventIds: [],
  unbackedSats: 0,
  movements: [],
});

describe("computeLots", () => {
  it("returns every member and nothing else for an empty log", () => {
    expect(computeLots([], FIFO_LOT_STRATEGY, [])).toEqual(emptyLots());
  });

  it("reads no clock", () => {
    const events = [
      makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
      makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 400 }),
    ];

    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_000_000));
    const early = computeLots(events, FIFO_LOT_STRATEGY, []);
    vi.setSystemTime(new Date(9_000_000));
    const late = computeLots(events, FIFO_LOT_STRATEGY, []);
    vi.useRealTimers();

    expect(late).toEqual(early);
  });

  it("mutates neither argument and returns no alias of an input event", () => {
    const events = [
      makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
      makeAcquisition({
        id: "evt_buy_2",
        occurredAt: 1_500,
        sats: 500,
        amountMinor: 1_000,
      }),
    ];
    const before = structuredClone(events);
    const strategy = FIFO_LOT_STRATEGY;

    const result = computeLots(events, strategy, []);

    expect(events).toEqual(before);
    expect(strategy).toBe(FIFO_LOT_STRATEGY);
    expect(result.lots).toHaveLength(2);
    expect(result.lots[0]).not.toBe(events[0]);

    const [first] = result.lots;

    if (first === undefined) {
      throw new Error("expected a first lot");
    }

    first.sourceId = "src_mutated";
    first.satsRemaining = 1;

    expect(events[0]?.sourceId).toBe("src_strike");
    expect(result.lots[1]?.satsRemaining).toBe(500);
  });

  it("orders by occurredAt and then by id in code-unit order", () => {
    const events = [
      makeAcquisition({ id: "evt_b", occurredAt: 1_000 }),
      makeAcquisition({ id: "evt_a", occurredAt: 1_000 }),
      makeAcquisition({ id: "evt_Z", occurredAt: 500 }),
      makeAcquisition({ id: "evt_á", occurredAt: 2_000 }),
    ];

    const ids = computeLots(events, FIFO_LOT_STRATEGY, []).lots.map(
      (openLot) => openLot.acquisitionEventId,
    );

    expect(ids).toEqual(["evt_Z", "evt_a", "evt_b", "evt_á"]);
  });

  it("yields a deeply equal result for a permutation of its input", () => {
    const events = makeRandomLog(7, 40);
    const expected = computeLots(events, FIFO_LOT_STRATEGY, []);

    for (let seed = 1; seed <= 10; seed += 1) {
      expect(
        computeLots(shuffled(events, seed), FIFO_LOT_STRATEGY, []),
      ).toEqual(expected);
    }
  });

  it("yields a deeply equal result for a permutation of a log with transfers", () => {
    const events = [
      makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: 1_500,
        sats: 300,
        amountMinor: null,
      }),
      makeOutflow({
        id: "evt_out",
        occurredAt: 2_000,
        sats: 400,
        feeSats: 50,
        pairingStatus: "paired",
        pairedEventId: "evt_in",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: 2_500,
        sats: 350,
        pairingStatus: "paired",
        pairedEventId: "evt_out",
      }),
      makeOutflow({
        id: "evt_out_broken",
        occurredAt: 3_000,
        sats: 100,
        pairingStatus: "paired",
        pairedEventId: null,
      }),
      makeInflow({ id: "evt_in_pending", occurredAt: 3_500, sats: 200 }),
    ];
    const expected = computeLots(events, FIFO_LOT_STRATEGY, []);

    for (let seed = 1; seed <= 5; seed += 1) {
      expect(
        computeLots(shuffled(events, seed), FIFO_LOT_STRATEGY, []),
      ).toEqual(expected);
    }
  });

  it("opens an acquisition's lot with its own amount, provenance and fields", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
          basisProvenance: "user",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([lot({ basisProvenance: "user" })]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unknownBasisSats).toBe(0);
  });

  it("opens an unknown-basis acquisition with no basis, never zero", () => {
    const result = computeLots(
      [
        makeUnknownBasisAcquisition({
          id: "evt_unknown",
          occurredAt: 1_000,
          sats: 300,
          amountMinor: null,
          basisProvenance: "unknown",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      {
        acquisitionEventId: "evt_unknown",
        acquiredAt: 1_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 300,
        satsRemaining: 300,
        basisMinor: null,
        basisProvenance: "unknown",
      },
    ]);
    expect(result.totalBasisMinor).toBe(0);
    expect(result.unknownBasisSats).toBe(300);
  });

  it("keeps a genuine zero basis known and inside the total", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 700,
          amountMinor: 0,
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ sats: 700, satsRemaining: 700, basisMinor: 0 }),
    ]);
    expect(result.totalBasisMinor).toBe(0);
    expect(result.unknownBasisSats).toBe(0);
  });

  it("takes an unknown-basis acquisition's known amount and provenance", () => {
    const result = computeLots(
      [
        makeUnknownBasisAcquisition({
          id: "evt_unknown",
          occurredAt: 1_000,
          sats: 100,
          amountMinor: 555,
          basisProvenance: "estimated",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      {
        acquisitionEventId: "evt_unknown",
        acquiredAt: 1_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 100,
        satsRemaining: 100,
        basisMinor: 555,
        basisProvenance: "estimated",
      },
    ]);
    expect(result.totalBasisMinor).toBe(555);
  });

  it("copies a null source pair onto the lot without inventing one", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: null,
          sourceLabel: null,
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots[0]?.sourceId).toBeNull();
    expect(result.lots[0]?.sourceLabel).toBeNull();
  });

  it("opens no returned lot for an acquisition of no sats", () => {
    const result = computeLots(
      [makeAcquisition({ id: "evt_buy", occurredAt: 1_000, sats: 0 })],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([]);
    expect(result.totalBasisMinor).toBe(0);
  });
});

describe("computeLots lot selection", () => {
  it("consumes the earliest open lot first under FIFO", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_first",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_second",
          occurredAt: 2_000,
          sats: 2_000,
          amountMinor: 20_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 3_000, sats: 1_500 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_second",
        acquiredAt: 2_000,
        sats: 2_000,
        satsRemaining: 1_500,
        basisMinor: 15_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(15_000);
  });

  it("draws in the order a caller-supplied strategy selects", () => {
    const latestFirst: LotStrategy = {
      select: (lots) => [...lots].reverse(),
    };

    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_first",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_second",
          occurredAt: 2_000,
          sats: 2_000,
          amountMinor: 20_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 3_000, sats: 1_500 }),
      ],
      latestFirst,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_first",
        acquiredAt: 1_000,
        sats: 1_000,
        satsRemaining: 1_000,
        basisMinor: 5_000,
      }),
      lot({
        acquisitionEventId: "evt_second",
        acquiredAt: 2_000,
        sats: 2_000,
        satsRemaining: 500,
        basisMinor: 5_000,
      }),
    ]);
  });
});

describe("computeLots consumption", () => {
  it("consumes a disposal's sats with the fee inside, never added", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeDisposal({
          id: "evt_sale",
          occurredAt: 2_000,
          sats: 400,
          feeSats: 100,
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ satsRemaining: 600, basisMinor: 3_000 }),
    ]);
  });

  it("closes a lot a disposal consumes exactly", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 1_000 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([]);
    expect(result.totalBasisMinor).toBe(0);
  });

  it("keeps the partial consumption's residual in the earliest consumed lot", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_lot_a",
          occurredAt: 1_000,
          sats: 300,
          amountMinor: 1_000,
        }),
        makeAcquisition({
          id: "evt_lot_b",
          occurredAt: 2_000,
          sats: 300,
          amountMinor: 1_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 3_000, sats: 250 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_lot_a",
        sats: 300,
        satsRemaining: 50,
        basisMinor: 167,
      }),
      lot({
        acquisitionEventId: "evt_lot_b",
        acquiredAt: 2_000,
        sats: 300,
        satsRemaining: 300,
        basisMinor: 1_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(1_167);
  });

  it("keeps the basis invariant across a multi-lot disposal", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_first",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_second",
          occurredAt: 2_000,
          sats: 2_000,
          amountMinor: 20_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 3_000, sats: 2_500 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    const established = 5_000 + 20_000;
    const consumed = 5_000 + 15_000;

    expect(result.totalBasisMinor).toBe(established - consumed);
    expect(result.lots[0]?.basisMinor).toBe(5_000);
  });

  it("reports a disposal larger than the log establishes without negative holdings", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 2_500,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 1_500 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([]);
    expect(result.unbackedSats).toBe(500);
  });

  it("an unpaired outflow draws only from its own source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy_strike",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_buy_cold",
          occurredAt: 1_500,
          sats: 1_000,
          amountMinor: 10_000,
          sourceId: "src_cold",
          sourceLabel: "Cold",
          externalId: "cold_buy",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_400,
          pairingStatus: "unpaired",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_buy_cold",
        acquiredAt: 1_500,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        basisMinor: 10_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(10_000);
    expect(result.unbackedSats).toBe(400);
  });

  it("a disposal draws only from its own source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy_strike",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_buy_cold",
          occurredAt: 1_500,
          sats: 1_000,
          amountMinor: 10_000,
          sourceId: "src_cold",
          sourceLabel: "Cold",
          externalId: "cold_buy",
        }),
        makeDisposal({
          id: "evt_sale",
          occurredAt: 2_000,
          sats: 1_400,
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_buy_cold",
        acquiredAt: 1_500,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        basisMinor: 10_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(10_000);
    expect(result.unbackedSats).toBe(400);
  });

  it("a disposed outflow draws only from its own source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy_strike",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_buy_cold",
          occurredAt: 1_500,
          sats: 1_000,
          amountMinor: 10_000,
          sourceId: "src_cold",
          sourceLabel: "Cold",
          externalId: "cold_buy",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_400,
          pairingStatus: "disposed",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_buy_cold",
        acquiredAt: 1_500,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        basisMinor: 10_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(10_000);
    expect(result.unbackedSats).toBe(400);
  });

  it("draws only from lots with no source for an event with no source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy_null",
          occurredAt: 1_000,
          sats: 600,
          amountMinor: 3_000,
          sourceId: null,
          sourceLabel: null,
        }),
        makeAcquisition({
          id: "evt_buy_strike",
          occurredAt: 1_500,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          sourceId: null,
          sourceLabel: null,
          pairingStatus: "unpaired",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_buy_strike",
        acquiredAt: 1_500,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unbackedSats).toBe(400);
  });

  it("keeps every amount an integer and never a float of a computed basis", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 300,
          amountMinor: 1_000,
        }),
        makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 250 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    const [openLot] = result.lots;

    expect(openLot?.basisMinor).toBe(167);
    expect(Number.isInteger(openLot?.basisMinor)).toBe(true);
    expect(Number.isInteger(openLot?.satsRemaining)).toBe(true);
    expect(Number.isInteger(result.totalBasisMinor)).toBe(true);
  });
});

describe("computeLots transfers", () => {
  it("moves a paired transfer's whole lot to the receiving source and realises nothing", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        sourceId: "src_cold",
        sourceLabel: "Cold",
      }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unknownBasisSats).toBe(0);
  });

  const expectKnownBasisCarriedToNative = ({
    sourceId,
    sourceLabel,
    descriptor,
    accountType,
    confirmedPrefix,
    expectedPrefix,
    expectedScriptType,
    expectedAddressPrefix,
  }: {
    sourceId: string;
    sourceLabel: string;
    descriptor: string;
    accountType: "legacy" | "nestedSegwit";
    confirmedPrefix: boolean;
    expectedPrefix: "xpub" | "ypub";
    expectedScriptType: "p2pkh" | "p2sh-p2wpkh";
    expectedAddressPrefix: "1" | "3";
  }) => {
    const validation = validateDescriptor(descriptor, {
      accountType,
      confirmedPrefix,
    });

    expect(validation).toEqual({
      valid: true,
      prefix: expectedPrefix,
      accountType,
      scriptType: expectedScriptType,
    });

    const nativeValidation = validateDescriptor(DEMO_WALLET_DESCRIPTOR, {
      accountType: "nativeSegwit",
      confirmedPrefix: false,
    });

    expect(nativeValidation).toEqual({
      valid: true,
      prefix: "zpub",
      accountType: "nativeSegwit",
      scriptType: "p2wpkh",
    });

    const legacyWalk = deriveWalletChains({ descriptor, accountType });
    const nativeWalk = deriveWalletChains({
      descriptor: DEMO_WALLET_DESCRIPTOR,
      accountType: "nativeSegwit",
    });

    expect(
      legacyWalk.external.addresses[0]?.address.startsWith(
        expectedAddressPrefix,
      ),
    ).toBe(true);
    expect(nativeWalk.external.addresses[0]?.address.startsWith("bc1")).toBe(
      true,
    );

    const pendingEvents = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: 1_000,
        sourceId,
        sourceLabel,
        externalId: "old_wallet_buy",
      }),
      makeOutflow({
        id: "evt_out",
        occurredAt: 2_000,
        sourceId,
        sourceLabel,
        externalId: "old_wallet_send",
        sats: 1_000,
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: 3_000,
        sourceId: "src_native",
        sourceLabel: "Native wallet",
        externalId: "native_receive",
        sats: 1_000,
      }),
    ];
    const events = pairLedgerEvents(pendingEvents, "evt_out", "evt_in", 4_000);
    const outflow = events.find((event) => event.id === "evt_out");
    const inflow = events.find((event) => event.id === "evt_in");

    expect(outflow).toMatchObject({
      type: "selfTransferOut",
      pairingStatus: "paired",
      pairedEventId: "evt_in",
      sourceId,
    });
    expect(inflow).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: "evt_out",
      sourceId: "src_native",
    });

    const result = computeLots(events, FIFO_LOT_STRATEGY, []);

    expect(result.lots).toEqual([
      lot({
        sourceId: "src_native",
        sourceLabel: "Native wallet",
      }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unknownBasisSats).toBe(0);
  };

  it("carries the known basis across a legacy-to-native self-transfer", () => {
    expectKnownBasisCarriedToNative({
      sourceId: "src_legacy",
      sourceLabel: "Old wallet",
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      accountType: "legacy",
      confirmedPrefix: true,
      expectedPrefix: "xpub",
      expectedScriptType: "p2pkh",
      expectedAddressPrefix: "1",
    });
  });

  it("carries the known basis across a nested-to-native self-transfer", () => {
    expectKnownBasisCarriedToNative({
      sourceId: "src_nested",
      sourceLabel: "Nested wallet",
      descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
      accountType: "nestedSegwit",
      confirmedPrefix: false,
      expectedPrefix: "ypub",
      expectedScriptType: "p2sh-p2wpkh",
      expectedAddressPrefix: "3",
    });
  });

  it("hands only the moved part of a lot to the receiving source", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 400,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ satsRemaining: 600, basisMinor: 3_000 }),
      lot({
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 400,
        satsRemaining: 400,
        basisMinor: 2_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
  });

  it("draws a paired movement from the lots at its own source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_cold_buy",
          occurredAt: 1_000,
          sourceId: "src_cold",
          sourceLabel: "Cold",
          externalId: "cold_buy",
        }),
        makeAcquisition({ id: "evt_buy", occurredAt: 2_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 3_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 4_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_cold_buy",
        acquiredAt: 1_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
      }),
      lot({
        acquisitionEventId: "evt_buy",
        acquiredAt: 2_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
      }),
    ]);
    expect(result.totalBasisMinor).toBe(10_000);
    expect(result.unbackedSats).toBe(0);
  });

  it("matches a lot with no source to a paired movement with no source", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sourceId: null,
          sourceLabel: null,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          sourceId: null,
          sourceLabel: null,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ sourceId: "src_cold", sourceLabel: "Cold" }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unbackedSats).toBe(0);
  });

  it("reports a paired movement's shortfall instead of another source's lots", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_cold_buy",
          occurredAt: 1_000,
          sourceId: "src_cold",
          sourceLabel: "Cold",
          externalId: "cold_buy",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_cold_buy",
        acquiredAt: 1_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
      }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unbackedSats).toBe(1_000);
  });

  it("a counterpart pair creates destination lots at the received amount", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 10_000,
          amountMinor: 50_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 10_000,
          feeSats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 6_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 6_000,
        satsRemaining: 6_000,
        basisMinor: 30_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(30_000);
    expect(result.unbackedSats).toBe(0);
    expect(result.brokenPairEventIds).toEqual([]);
  });

  it("a counterpart pair places only the moved amount when the inflow exceeds it", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 10_000,
          amountMinor: 50_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 10_000,
          feeSats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 12_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 9_000,
        satsRemaining: 9_000,
        basisMinor: 45_000,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(45_000);
    expect(result.unbackedSats).toBe(0);
  });

  it("moves sats - feeSats and consumes the fee's basis", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 100_000,
          amountMinor: 500_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 10_000,
          feeSats: 500,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 9_500,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ sats: 100_000, satsRemaining: 90_000, basisMinor: 450_000 }),
      lot({
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 9_500,
        satsRemaining: 9_500,
        basisMinor: 47_500,
      }),
    ]);

    const established = 500_000;
    const consumed = 2_500;

    expect(result.totalBasisMinor).toBe(established - consumed);
  });

  it("moves a whole unknown-basis lot without inventing a basis", () => {
    const result = computeLots(
      [
        makeInflow({
          id: "evt_in_unresolved",
          occurredAt: 1_000,
          sats: 1_000,
          pairingStatus: "unpaired",
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
          sourceId: "src_cold",
          sourceLabel: "Cold",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
          sourceId: "src_strike",
          sourceLabel: "Strike",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_in_unresolved",
        acquiredAt: 1_000,
        satsRemaining: 1_000,
        basisMinor: null,
        basisProvenance: "unknown",
      }),
    ]);
    expect(result.unknownBasisSats).toBe(1_000);
    expect(result.totalBasisMinor).toBe(0);
  });

  it("moves nothing when the outflow is entirely its fee", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 200,
          feeSats: 200,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 0,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ satsRemaining: 800, basisMinor: 4_000 }),
    ]);
    expect(result.totalBasisMinor).toBe(4_000);
  });

  it("consumes a lot the movement closes entirely as its fee", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_first",
          occurredAt: 1_000,
          sats: 500,
          amountMinor: 1_000,
        }),
        makeAcquisition({
          id: "evt_second",
          occurredAt: 1_500,
          sats: 200,
          amountMinor: 400,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 700,
          feeSats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 400,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_first",
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 400,
        satsRemaining: 400,
        basisMinor: 800,
      }),
    ]);
    expect(result.totalBasisMinor).toBe(800);
  });

  it("leaves a lot a movement never reaches untouched", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_first",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeAcquisition({
          id: "evt_second",
          occurredAt: 1_500,
          sats: 2_000,
          amountMinor: 20_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 500,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 500,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({
        acquisitionEventId: "evt_first",
        satsRemaining: 500,
        basisMinor: 2_500,
      }),
      lot({
        acquisitionEventId: "evt_first",
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 500,
        satsRemaining: 500,
        basisMinor: 2_500,
      }),
      lot({
        acquisitionEventId: "evt_second",
        acquiredAt: 1_500,
        sats: 2_000,
        satsRemaining: 2_000,
        basisMinor: 20_000,
      }),
    ]);
  });

  it("does not add the inbound side's own sats", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 1_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 1_200,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ sourceId: "src_cold", sourceLabel: "Cold" }),
    ]);
    expect(result.totalBasisMinor).toBe(5_000);
  });

  it("treats a null fee and an explicit zero fee alike", () => {
    const makeLog = (feeSats: number | null) => [
      makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
      makeOutflow({
        id: "evt_out",
        occurredAt: 2_000,
        sats: 400,
        feeSats,
        pairingStatus: "paired",
        pairedEventId: "evt_in",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: 3_000,
        sats: 400,
        pairingStatus: "paired",
        pairedEventId: "evt_out",
      }),
    ];

    expect(computeLots(makeLog(null), FIFO_LOT_STRATEGY, [])).toEqual(
      computeLots(makeLog(0), FIFO_LOT_STRATEGY, []),
    );
  });

  it("consumes nothing for a pending outflow, its fee included", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          feeSats: 50,
          pairingStatus: "pending",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([lot()]);
    expect(result.pendingOutflowSats).toBe(400);
    expect(result.pendingOutflowEventIds).toEqual(["evt_out"]);
  });

  it("consumes an unpaired outflow exactly as a disposal of the same sats", () => {
    const unpaired = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          pairingStatus: "unpaired",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );
    const disposed = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 400 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(unpaired.lots).toEqual(disposed.lots);
    expect(unpaired.totalBasisMinor).toBe(disposed.totalBasisMinor);
    expect(unpaired.pendingOutflowSats).toBe(0);
    expect(unpaired.pendingOutflowEventIds).toEqual([]);
  });

  it("consumes a declared outflow exactly as an unpaired outflow of the same sats", () => {
    const declared = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          feeSats: 50,
          pairingStatus: "disposed",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );
    const unpaired = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          feeSats: 50,
          pairingStatus: "unpaired",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );
    const sold = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeDisposal({ id: "evt_sale", occurredAt: 2_000, sats: 400 }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(declared.lots).toEqual(unpaired.lots);
    expect(declared.lots).toEqual(sold.lots);
    expect(declared.totalBasisMinor).toBe(unpaired.totalBasisMinor);
    expect(declared.pendingOutflowSats).toBe(0);
    expect(declared.pendingOutflowEventIds).toEqual([]);
  });

  it("opens a no-basis lot for an unresolved inbound and consumes nothing", () => {
    const result = computeLots(
      [
        makeInflow({
          id: "evt_in",
          occurredAt: 1_000,
          sats: 2_900,
          pairingStatus: "unpaired",
          sourceId: "src_cold",
          sourceLabel: "Cold",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      {
        acquisitionEventId: "evt_in",
        acquiredAt: 1_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 2_900,
        satsRemaining: 2_900,
        basisMinor: null,
        basisProvenance: "unknown",
      },
    ]);
    expect(result.unknownBasisSats).toBe(2_900);
    expect(result.totalBasisMinor).toBe(0);
  });

  it("reads a dismissed outflow as provisional and opens a lot for a dismissed inflow", () => {
    const outflowOnly = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 400,
          pairingStatus: "dismissed",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );
    const inflowOnly = computeLots(
      [
        makeInflow({
          id: "evt_in",
          occurredAt: 1_000,
          sats: 2_900,
          pairingStatus: "dismissed",
          sourceId: "src_cold",
          sourceLabel: "Cold",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(outflowOnly.lots).toEqual([lot()]);
    expect(outflowOnly.pendingOutflowSats).toBe(400);
    expect(outflowOnly.pendingOutflowEventIds).toEqual(["evt_out"]);
    expect(outflowOnly.brokenPairEventIds).toEqual([]);
    expect(inflowOnly.lots).toEqual([
      lot({
        acquisitionEventId: "evt_in",
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 2_900,
        satsRemaining: 2_900,
        basisMinor: null,
        basisProvenance: "unknown",
      }),
    ]);
    expect(inflowOnly.unknownBasisSats).toBe(2_900);
  });

  it("ignores an acquisition's fee", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
          feeSats: 700,
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([lot()]);
    expect(result.totalBasisMinor).toBe(5_000);
  });

  it("bounds a fee larger than the sats it accompanies", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 500,
          amountMinor: 1_000,
        }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 100,
          feeSats: 900,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 100,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot({ sats: 500, satsRemaining: 400, basisMinor: 800 }),
    ]);
    expect(result.unbackedSats).toBe(0);
  });
});

describe("computeLots broken pairs", () => {
  const nullCounterpart = () =>
    makeOutflow({
      id: "evt_out_null",
      occurredAt: 2_000,
      sats: 1_000,
      pairingStatus: "paired",
      pairedEventId: null,
    });
  const absentCounterpart = () =>
    makeOutflow({
      id: "evt_out_absent",
      occurredAt: 2_100,
      sats: 500,
      pairingStatus: "paired",
      pairedEventId: "evt_missing",
    });
  const nonTransferCounterpart = () =>
    makeOutflow({
      id: "evt_out_acquisition",
      occurredAt: 2_200,
      sats: 400,
      pairingStatus: "paired",
      pairedEventId: "evt_buy",
    });

  it("reads a paired row without evidence as pending and reports it", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        nullCounterpart(),
        absentCounterpart(),
        nonTransferCounterpart(),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([lot()]);
    expect(result.brokenPairEventIds).toEqual([
      "evt_out_null",
      "evt_out_absent",
      "evt_out_acquisition",
    ]);
    expect(result.pendingOutflowSats).toBe(1_900);
    expect(result.pendingOutflowEventIds).toEqual([
      "evt_out_null",
      "evt_out_absent",
      "evt_out_acquisition",
    ]);
  });

  it("requires the counterpart to point back at the event", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_other_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.lots).toEqual([
      lot(),
      {
        acquisitionEventId: "evt_in",
        acquiredAt: 3_000,
        sourceId: "src_cold",
        sourceLabel: "Cold",
        sats: 300,
        satsRemaining: 300,
        basisMinor: null,
        basisProvenance: "unknown",
      },
    ]);
    expect(result.brokenPairEventIds).toEqual(["evt_out", "evt_in"]);
    expect(result.pendingOutflowSats).toBe(300);
  });

  it("requires both sides to declare the pair", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 300,
          pairingStatus: "pending",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.brokenPairEventIds).toEqual(["evt_out"]);
    expect(result.pendingOutflowSats).toBe(300);
    expect(result.unknownBasisSats).toBe(300);
  });

  it("requires one outflow and one inflow", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out_a",
          occurredAt: 2_000,
          sats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_out_b",
        }),
        makeOutflow({
          id: "evt_out_b",
          occurredAt: 3_000,
          sats: 300,
          pairingStatus: "paired",
          pairedEventId: "evt_out_a",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.brokenPairEventIds).toEqual(["evt_out_a", "evt_out_b"]);
    expect(result.pendingOutflowSats).toBe(600);
    expect(result.lots).toEqual([lot()]);
  });

  it("does not list a valid pair", () => {
    const result = computeLots(
      [
        makeAcquisition({ id: "evt_buy", occurredAt: 1_000 }),
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          pairingStatus: "paired",
          pairedEventId: "evt_in",
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          pairingStatus: "paired",
          pairedEventId: "evt_out",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.brokenPairEventIds).toEqual([]);
  });

  it("reports an outflow's recorded sats as exposure even when no lot backs them", () => {
    const result = computeLots(
      [
        makeOutflow({
          id: "evt_out",
          occurredAt: 2_000,
          sats: 750,
          pairingStatus: "pending",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(result.pendingOutflowSats).toBe(750);
    expect(result.lots).toEqual([]);
    expect(result.unbackedSats).toBe(0);
  });
});

describe("computeLots totals", () => {
  it("reports totalBasisMinor as the sum of the returned lots' non-null basis", () => {
    const result = computeLots(
      [
        makeAcquisition({
          id: "evt_buy",
          occurredAt: 1_000,
          sats: 1_000,
          amountMinor: 5_000,
        }),
        makeUnknownBasisAcquisition({
          id: "evt_unknown",
          occurredAt: 2_000,
          sats: 300,
          amountMinor: null,
        }),
        makeInflow({
          id: "evt_in",
          occurredAt: 3_000,
          sats: 200,
          pairingStatus: "pending",
        }),
      ],
      FIFO_LOT_STRATEGY,
      [],
    );

    const summed = result.lots.reduce(
      (total, openLot) => total + (openLot.basisMinor ?? 0),
      0,
    );
    const unknown = result.lots.reduce(
      (total, openLot) =>
        total + (openLot.basisMinor === null ? openLot.satsRemaining : 0),
      0,
    );

    expect(result.totalBasisMinor).toBe(summed);
    expect(result.totalBasisMinor).toBe(5_000);
    expect(result.unknownBasisSats).toBe(unknown);
    expect(result.unknownBasisSats).toBe(500);
  });
});

describe("computeLots over generated logs", () => {
  it("is total, keeps its invariants and conserves sats", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const events = makeRandomLog(seed, 30);
      const result = computeLots(events, FIFO_LOT_STRATEGY, []);

      for (const openLot of result.lots) {
        expect(openLot.satsRemaining).toBeGreaterThan(0);
        expect(openLot.satsRemaining).toBeLessThanOrEqual(openLot.sats);
        expect(Number.isInteger(openLot.sats)).toBe(true);
        expect(Number.isInteger(openLot.satsRemaining)).toBe(true);

        if (openLot.basisMinor !== null) {
          expect(Number.isInteger(openLot.basisMinor)).toBe(true);
          expect(openLot.basisMinor).toBeGreaterThanOrEqual(0);
        }
      }

      expect(result.totalBasisMinor).toBe(
        result.lots.reduce(
          (total, openLot) => total + (openLot.basisMinor ?? 0),
          0,
        ),
      );
      expect(result.unknownBasisSats).toBe(
        result.lots.reduce(
          (total, openLot) =>
            total + (openLot.basisMinor === null ? openLot.satsRemaining : 0),
          0,
        ),
      );
      expect(result.unbackedSats).toBeGreaterThanOrEqual(0);
      expect(new Set(result.brokenPairEventIds).size).toBe(
        result.brokenPairEventIds.length,
      );

      const establishedSats = events.reduce(
        (total, event) =>
          event.type === "acquisition" ||
          event.type === "unknownBasisAcquisition" ||
          (event.type === "selfTransferIn" && event.pairingStatus !== "paired")
            ? total + event.sats
            : total,
        0,
      );
      const requestedSats = events.reduce(
        (total, event) =>
          event.type === "disposal" ||
          (event.type === "selfTransferOut" &&
            event.pairingStatus !== "pending")
            ? total + event.sats
            : total,
        0,
      );
      const openSats = result.lots.reduce(
        (total, openLot) => total + openLot.satsRemaining,
        0,
      );

      expect(establishedSats - openSats).toBe(
        requestedSats - result.unbackedSats,
      );
      expect(
        computeLots(shuffled(events, seed + 100), FIFO_LOT_STRATEGY, []),
      ).toEqual(result);
    }
  });
});
