import { describe, expect, it } from "vitest";
import { computeLots, FIFO_LOT_STRATEGY } from "../accounting";
import {
  type AcquisitionEvent,
  type SelfTransferInEvent,
  type SelfTransferOutEvent,
  selfTransferInEventSchema,
  selfTransferOutEventSchema,
  type UnknownBasisAcquisitionEvent,
} from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import { makeUtxo } from "../test/chain-state";
import {
  type ProduceWalletOutputDecisionsOptions,
  produceWalletPassDecisions,
  produceWalletSpendOutflows,
} from "./produce";
import type { ChainStateUtxo } from "./row";

const NOW = 1_800_000_000_000;
const BLOCK_TIME = 1_700_000_000_000;
const SPEND_TXID = "a1".repeat(32);
const SPEND_TIME = BLOCK_TIME + 60_000;
const SPEND_HEIGHT = 800_010;
const SPEND_FEE_SATS = 1_000;

type UtxoOverrides = Partial<Parameters<typeof makeUtxo>[0]>;

const makeSpentRow = (overrides: UtxoOverrides = {}) =>
  makeUtxo({
    spentByTxid: SPEND_TXID,
    spentBlockHeight: SPEND_HEIGHT,
    spentBlockTime: SPEND_TIME,
    spentFeeSats: SPEND_FEE_SATS,
    ...overrides,
  });

const makeChange = (overrides: UtxoOverrides = {}) =>
  makeUtxo({
    id: `wallet_a:${SPEND_TXID}:1`,
    txid: SPEND_TXID,
    vout: 1,
    valueSats: 69_000,
    blockHeight: SPEND_HEIGHT,
    blockTime: SPEND_TIME,
    ...overrides,
  });

const IN_BAND_CHANGE_SATS = 64_000;
const IN_BAND_DESTINATION_SATS = 55_000;
const IN_BAND_SATS = 56_000;
const RECEIVING_SOURCE = { id: "wallet_paper", label: "Paper wallet" };
const RECEIVING_DESCRIPTOR = "descriptor_paper";

const makeInBandChange = (walletId = "wallet_a") =>
  makeUtxo({
    id: `${walletId}:${SPEND_TXID}:2`,
    walletId,
    txid: SPEND_TXID,
    vout: 2,
    valueSats: IN_BAND_CHANGE_SATS,
    blockHeight: SPEND_HEIGHT,
    blockTime: SPEND_TIME,
  });

const makeReceivingOutput = (valueSats: number) =>
  makeUtxo({
    id: `${RECEIVING_SOURCE.id}:${SPEND_TXID}:0`,
    walletId: RECEIVING_SOURCE.id,
    txid: SPEND_TXID,
    vout: 0,
    valueSats,
    blockHeight: SPEND_HEIGHT,
    blockTime: SPEND_TIME,
  });

const makeDestination = (overrides: UtxoOverrides = {}) =>
  makeUtxo({
    id: `wallet_a:${SPEND_TXID}:0`,
    txid: SPEND_TXID,
    vout: 0,
    valueSats: 119_000,
    blockHeight: SPEND_HEIGHT,
    blockTime: SPEND_TIME,
    ...overrides,
  });

const makeOutflow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "outflow_1",
  type: "selfTransferOut",
  occurredAt: BLOCK_TIME,
  updatedAt: 1_600_000_000_000,
  settlementCurrency: "USD",
  sats: 50_000,
  feeSats: 0,
  description: null,
  note: null,
  sourceId: "source_strike",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "strike-send-1",
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const hashlessSpendOutflow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => {
  const externalId = `wallet_a:${SPEND_TXID}`;

  return makeOutflow({
    id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
    occurredAt: SPEND_TIME,
    sourceId: "wallet_a",
    sourceLabel: "Cold wallet",
    externalId,
    txid: null,
    ...overrides,
  });
};

const makeStoredReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx1:0"),
  type: "unknownBasisAcquisition",
  occurredAt: BLOCK_TIME,
  updatedAt: 1_600_000_000_000,
  settlementCurrency: "USD",
  sats: 50_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "wallet_a",
  sourceLabel: "Cold wallet",
  counterparty: null,
  externalId: "tx1:0",
  txid: "tx1",
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

const makeWalletSources = (
  overrides: Partial<{
    sourceId: string;
    descriptor: string;
    createdAt: number;
  }>[] = [],
) =>
  overrides.map((source, index) => ({
    sourceId: source.sourceId ?? "wallet_a",
    descriptor: source.descriptor ?? "descriptor_a",
    createdAt: source.createdAt ?? index + 1,
  }));

const spendOptions = (
  overrides: Partial<Parameters<typeof produceWalletSpendOutflows>[0]> = {},
): Parameters<typeof produceWalletSpendOutflows>[0] => ({
  outputs: [],
  events: [],
  deletedEventIds: [],
  wallet: { id: "wallet_a", label: "Cold wallet" },
  walletSources: [],
  settlementCurrency: "USD",
  now: NOW,
  ...overrides,
});

const outputOptions = (
  overrides: Partial<ProduceWalletOutputDecisionsOptions> = {},
): ProduceWalletOutputDecisionsOptions => ({
  outputs: [],
  events: [],
  deletedEventIds: [],
  wallet: { id: "wallet_a", label: "Cold wallet" },
  walletSources: [],
  settlementCurrency: "USD",
  windowMs: 86_400_000,
  toleranceSats: 10_000,
  now: NOW,
  ...overrides,
});

const passOptions = (
  overrides: Partial<Parameters<typeof produceWalletPassDecisions>[0]> = {},
): Parameters<typeof produceWalletPassDecisions>[0] => ({
  ...outputOptions(),
  walletSources: [],
  ...overrides,
});

const spendingPassOutflow = (): SelfTransferOutEvent => {
  const { outflows } = produceWalletPassDecisions(
    passOptions({
      outputs: [makeSpentRow({ valueSats: 120_000 }), makeInBandChange()],
    }),
  );
  const [outflow] = outflows;

  if (outflow === undefined) {
    throw new Error("expected the spending pass to write an outflow");
  }

  return outflow;
};

const receivingPass = (
  outflow: SelfTransferOutEvent,
  outputs: readonly ChainStateUtxo[],
) =>
  produceWalletPassDecisions(
    passOptions({
      outputs,
      events: [outflow],
      wallet: RECEIVING_SOURCE,
      walletSources: makeWalletSources([
        {
          sourceId: RECEIVING_SOURCE.id,
          descriptor: RECEIVING_DESCRIPTOR,
        },
      ]),
    }),
  );

const transferInOf = (
  receipt: SelfTransferInEvent | UnknownBasisAcquisitionEvent | undefined,
) => {
  if (receipt === undefined || receipt.type !== "selfTransferIn") {
    throw new Error("expected a selfTransferIn");
  }

  return receipt;
};

describe("produceWalletSpendOutflows", () => {
  it("C4 — writes one pending outflow for a confirmed spend of the wallet's output", () => {
    const [outflow, ...rest] = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()] }),
    );

    expect(rest).toEqual([]);
    expect(outflow).toEqual({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_a:${SPEND_TXID}`,
      ),
      type: "selfTransferOut",
      occurredAt: SPEND_TIME,
      updatedAt: NOW,
      settlementCurrency: "USD",
      sats: 50_000,
      feeSats: SPEND_FEE_SATS,
      description: null,
      note: null,
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      counterparty: null,
      externalId: `wallet_a:${SPEND_TXID}`,
      txid: SPEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(outflow).not.toHaveProperty("amountMinor");
    expect(outflow).not.toHaveProperty("basisProvenance");
    expect(outflow).not.toHaveProperty("classification");
  });

  it("C5 — sums only the wallet's own spent outputs", () => {
    const [outflow] = produceWalletSpendOutflows(
      spendOptions({
        outputs: [
          makeSpentRow({ valueSats: 40_000 }),
          makeSpentRow({
            id: "wallet_a:tx2:1",
            txid: "tx2",
            vout: 1,
            valueSats: 30_000,
          }),
        ],
      }),
    );

    expect(outflow?.sats).toBe(70_000);
  });

  it("C6 — writes one event for one spending transaction however many rows it spent", () => {
    const outflows = produceWalletSpendOutflows(
      spendOptions({
        outputs: [
          makeSpentRow({ valueSats: 40_000 }),
          makeSpentRow({
            id: "wallet_a:tx2:1",
            txid: "tx2",
            vout: 1,
            valueSats: 30_000,
          }),
        ],
      }),
    );

    expect(outflows).toHaveLength(1);
    expect(outflows[0]?.sats).toBe(70_000);
    expect(outflows[0]?.feeSats).toBe(SPEND_FEE_SATS);
  });

  it("C6 — writes nothing when the spending transaction's rows carry no fee", () => {
    expect(
      produceWalletSpendOutflows(
        spendOptions({
          outputs: [
            makeSpentRow({ spentFeeSats: null }),
            makeSpentRow({
              id: "wallet_a:tx2:1",
              txid: "tx2",
              vout: 1,
              spentFeeSats: null,
            }),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("C8 — gives two wallets over one transaction two wallet-scoped ids and sums", () => {
    const [first] = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow({ valueSats: 40_000 })] }),
    );
    const [second] = produceWalletSpendOutflows(
      spendOptions({
        outputs: [makeSpentRow({ walletId: "wallet_b", valueSats: 60_000 })],
        wallet: { id: "wallet_b", label: "Second wallet" },
      }),
    );

    expect(first?.id).not.toBe(second?.id);
    expect(first?.externalId).toBe(`wallet_a:${SPEND_TXID}`);
    expect(second?.externalId).toBe(`wallet_b:${SPEND_TXID}`);
    expect(first?.sats).toBe(40_000);
    expect(second?.sats).toBe(60_000);
    expect(first?.feeSats).toBe(SPEND_FEE_SATS);
    expect(second?.feeSats).toBe(SPEND_FEE_SATS);
  });

  it("C8, C9 — reproduces the event on a second pass and writes nothing when it exists", () => {
    const first = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()] }),
    );
    const again = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()] }),
    );
    const withEvent = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()], events: first }),
    );

    expect(again).toEqual(first);
    expect(withEvent).toEqual([]);
  });

  it("C7 — produceWalletSpendOutflows writes no outflow whose id a tombstone holds and leaves every other outflow unchanged", () => {
    const tombstoned = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.walletSpend,
      `wallet_a:${SPEND_TXID}`,
    );
    const otherTxid = "dd".repeat(32);
    const otherSpend = makeSpentRow({
      id: "wallet_a:tx1:1",
      vout: 1,
      spentByTxid: otherTxid,
    });
    const withoutTombstone = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow(), otherSpend] }),
    );
    const withTombstone = produceWalletSpendOutflows(
      spendOptions({
        outputs: [makeSpentRow(), otherSpend],
        deletedEventIds: [tombstoned],
      }),
    );

    expect(withoutTombstone.map((outflow) => outflow.txid)).toEqual([
      SPEND_TXID,
      otherTxid,
    ]);
    expect(withTombstone.map((outflow) => outflow.txid)).toEqual([otherTxid]);
    expect(withTombstone[0]).toEqual(
      withoutTombstone.find((outflow) => outflow.txid === otherTxid),
    );
  });

  it("C9 — leaves an event already at the id exactly as it was written", () => {
    const stored = makeOutflow({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_a:${SPEND_TXID}`,
      ),
      sats: 1,
      feeSats: 2,
      occurredAt: 1,
      settlementCurrency: "EUR",
      sourceId: "wallet_original",
      sourceLabel: "Original",
      externalId: `wallet_a:${SPEND_TXID}`,
      txid: SPEND_TXID,
    });

    expect(
      produceWalletSpendOutflows(
        spendOptions({ outputs: [makeSpentRow()], events: [stored] }),
      ),
    ).toEqual([]);
  });

  it("C10 — writes no unpaired status", () => {
    const outflows = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()] }),
    );

    expect(JSON.stringify(outflows)).not.toContain("unpaired");
  });

  it("C11 — carries the currency the pass was created under", () => {
    const [outflow] = produceWalletSpendOutflows(
      spendOptions({ outputs: [makeSpentRow()], settlementCurrency: "EUR" }),
    );

    expect(outflow?.settlementCurrency).toBe("EUR");
  });

  it("C2 — writes nothing for an unconfirmed spend", () => {
    expect(
      produceWalletSpendOutflows(
        spendOptions({
          outputs: [
            makeSpentRow({ spentBlockHeight: null, spentBlockTime: null }),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("C34 — reads the fee from the rows and never computes it", () => {
    const [outflow] = produceWalletSpendOutflows(
      spendOptions({
        outputs: [
          makeSpentRow({ valueSats: 40_000, spentFeeSats: 250 }),
          makeSpentRow({
            id: "wallet_a:tx2:1",
            txid: "tx2",
            vout: 1,
            valueSats: 30_000,
            spentFeeSats: 250,
          }),
        ],
      }),
    );

    expect(outflow?.feeSats).toBe(250);
    expect(outflow?.sats).toBe(70_000);
  });
});

describe("the descriptor election", () => {
  it("C41 — elects the first source by createdAt and then id", () => {
    const walletSources = makeWalletSources([
      { sourceId: "wallet_b", descriptor: "shared", createdAt: 2 },
      { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
    ]);

    expect(
      produceWalletSpendOutflows(
        spendOptions({
          outputs: [makeSpentRow()],
          walletSources,
          wallet: { id: "wallet_b", label: "Second" },
        }),
      ),
    ).toEqual([]);
    expect(
      produceWalletSpendOutflows(
        spendOptions({ outputs: [makeSpentRow()], walletSources }),
      ),
    ).toHaveLength(1);
  });

  it("C41 — gives the same writer whatever order the sources arrive in", () => {
    const sources = makeWalletSources([
      { sourceId: "wallet_z", descriptor: "shared", createdAt: 1 },
      { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
      { sourceId: "wallet_m", descriptor: "shared", createdAt: 3 },
    ]);
    const reversed = [...sources].reverse();
    const writers = (walletSources: typeof sources) =>
      ["wallet_a", "wallet_z", "wallet_m"].filter(
        (walletId) =>
          produceWalletSpendOutflows(
            spendOptions({
              outputs: [makeSpentRow({ walletId })],
              walletSources,
              wallet: { id: walletId, label: walletId },
            }),
          ).length === 1,
      );

    expect(writers(sources)).toEqual(["wallet_a"]);
    expect(writers(reversed)).toEqual(["wallet_a"]);
  });

  it("C41 — always writes for a source alone in its group", () => {
    const walletSources = makeWalletSources([
      { sourceId: "wallet_a", descriptor: "own", createdAt: 2 },
      { sourceId: "wallet_b", descriptor: "other", createdAt: 1 },
    ]);

    expect(
      produceWalletSpendOutflows(
        spendOptions({ outputs: [makeSpentRow()], walletSources }),
      ),
    ).toHaveLength(1);
  });

  it("C43 — a non-elected source writes no outflow but keeps its receipt pass", () => {
    const walletSources = makeWalletSources([
      { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
      { sourceId: "wallet_b", descriptor: "shared", createdAt: 2 },
    ]);
    const inbound = makeUtxo({
      id: "wallet_b:funding:0",
      walletId: "wallet_b",
      txid: "funding",
      vout: 0,
      valueSats: 70_000,
    });
    const { receipts, outflows } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ walletId: "wallet_b" }), inbound],
        walletSources,
        wallet: { id: "wallet_b", label: "Second" },
      }),
    );

    expect(outflows).toEqual([]);
    expect(
      receipts.some(
        (decision) =>
          decision.receipt.id ===
          makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "funding:0"),
      ),
    ).toBe(true);
  });

  it("C44 — a removed writer is not replaced by a second outflow", () => {
    const removed = makeOutflow({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_gone:${SPEND_TXID}`,
      ),
      sourceId: "wallet_gone",
      sourceLabel: "Removed",
      externalId: `wallet_gone:${SPEND_TXID}`,
      txid: SPEND_TXID,
    });
    const walletSources = makeWalletSources([
      { sourceId: "wallet_a", descriptor: "shared", createdAt: 2 },
    ]);

    expect(
      produceWalletSpendOutflows(
        spendOptions({
          outputs: [makeSpentRow()],
          events: [removed],
          walletSources,
        }),
      ),
    ).toEqual([]);
  });

  it("C44 — a co-spend with a live source is not suppressed", () => {
    const live = makeOutflow({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_b:${SPEND_TXID}`,
      ),
      sourceId: "wallet_b",
      sourceLabel: "Second",
      externalId: `wallet_b:${SPEND_TXID}`,
      txid: SPEND_TXID,
    });
    const walletSources = makeWalletSources([
      { sourceId: "wallet_a", descriptor: "descriptor_a", createdAt: 1 },
      { sourceId: "wallet_b", descriptor: "descriptor_b", createdAt: 2 },
    ]);

    expect(
      produceWalletSpendOutflows(
        spendOptions({
          outputs: [makeSpentRow()],
          events: [live],
          walletSources,
        }),
      ),
    ).toHaveLength(1);
  });
});

describe("produceWalletPassDecisions", () => {
  it("C31 — writes no receipt for a change output of the wallet's own spend", () => {
    const { receipts } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), makeChange()],
      }),
    );

    expect(
      receipts.some((decision) => decision.output.id === makeChange().id),
    ).toBe(false);
  });

  it("C31 — leaves an existing event at the change output's id unchanged", () => {
    const stored = makeStoredReceipt({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.wallet,
        `${SPEND_TXID}:1`,
      ),
      externalId: `${SPEND_TXID}:1`,
      txid: SPEND_TXID,
      sats: 69_000,
    });

    expect(
      produceWalletPassDecisions(
        passOptions({
          outputs: [
            makeSpentRow({ blockTime: SPEND_TIME - 2 * 86_400_000 }),
            makeChange(),
          ],
          events: [
            hashlessSpendOutflow({ sats: 50_000, feeSats: SPEND_FEE_SATS }),
            stored,
          ],
        }),
      ).receipts.some((decision) => decision.output.id === makeChange().id),
    ).toBe(false);
  });

  it("C32 — keeps ADR-0027's mapping for an output of a transaction this wallet did not spend", () => {
    const inbound = makeUtxo({
      id: "wallet_a:funding:0",
      txid: "funding",
      vout: 0,
      valueSats: 70_000,
    });
    const { receipts } = produceWalletPassDecisions(
      passOptions({ outputs: [makeSpentRow(), inbound] }),
    );

    expect(
      receipts.find((decision) => decision.output.id === inbound.id)?.receipt
        .type,
    ).toBe("unknownBasisAcquisition");
  });

  it("C7 — writes the destination receipt and pairs a pure self-spend in one pass", () => {
    const decisions = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), makeDestination()],
      }),
    );
    const destination = decisions.receipts.find(
      (decision) => decision.output.id === makeDestination().id,
    );
    const receipt = transferInOf(destination?.receipt);
    const [outflow] = decisions.outflows;

    expect(receipt.pairingStatus).toBe("paired");
    expect(receipt.pairedEventId).toBe(outflow?.id);
    expect(outflow?.pairingStatus).toBe("paired");
    expect(outflow?.pairedEventId).toBe(receipt.id);
    expect(selfTransferOutEventSchema.safeParse(outflow).success).toBe(true);
    expect(selfTransferInEventSchema.safeParse(receipt).success).toBe(true);
  });

  it("C7, C9 — pairs a destination receipt with an outflow an earlier pass wrote, leaving its recorded fields alone", () => {
    const pending: SelfTransferOutEvent = {
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_a:${SPEND_TXID}`,
      ),
      type: "selfTransferOut",
      occurredAt: SPEND_TIME,
      updatedAt: 1_600_000_000_000,
      settlementCurrency: "USD",
      sats: 120_000,
      feeSats: SPEND_FEE_SATS,
      description: null,
      note: null,
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      counterparty: null,
      externalId: `wallet_a:${SPEND_TXID}`,
      txid: SPEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };
    const { receipts, outflows } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), makeDestination()],
        events: [pending],
      }),
    );
    const receipt = transferInOf(
      receipts.find((decision) => decision.output.id === makeDestination().id)
        ?.receipt,
    );
    const [written] = outflows;

    expect(outflows).toHaveLength(1);
    expect(written?.id).toBe(pending.id);
    expect(written?.pairingStatus).toBe("paired");
    expect(written?.pairedEventId).toBe(receipt.id);
    expect(written?.sats).toBe(120_000);
    expect(written?.feeSats).toBe(SPEND_FEE_SATS);
    expect(written?.occurredAt).toBe(SPEND_TIME);
    expect(written?.sourceId).toBe("wallet_a");
  });

  it("C20 — a pending spend with change consumes nothing and reports the sats that left the wallet", () => {
    const acquisition = makeStoredReceipt({
      id: "evt_funding",
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      sats: 120_000,
      occurredAt: BLOCK_TIME - 1_000,
      externalId: "funding:0",
      txid: "funding",
    });
    const { outflows } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), makeChange()],
        events: [acquisition],
      }),
    );
    const pending = computeLots(
      [acquisition, ...outflows],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(outflows[0]?.sats).toBe(51_000);
    expect(pending.pendingOutflowSats).toBe(51_000);
    expect(pending.lots[0]?.satsRemaining).toBe(120_000);
    expect(pending.unknownBasisSats).toBe(120_000);
  });

  it("C12 — mutates neither its rows, its log nor its sources", () => {
    const rows = [makeSpentRow({ valueSats: 120_000 }), makeDestination()];
    const events = [makeOutflow()];
    const sources = makeWalletSources([{ createdAt: 1 }]);
    const rowsSnapshot = rows.map((row) => ({ ...row }));
    const eventsSnapshot = events.map((event) => ({ ...event }));
    const sourcesSnapshot = sources.map((source) => ({ ...source }));

    produceWalletPassDecisions(
      passOptions({ outputs: rows, events, walletSources: sources }),
    );

    expect(rows).toEqual(rowsSnapshot);
    expect(events).toEqual(eventsSnapshot);
    expect(sources).toEqual(sourcesSnapshot);
  });
});

describe("a spend with change", () => {
  it("C1, C30 — writes the destination plus the fee and nothing for the in-band change", () => {
    const change = makeInBandChange();
    const { receipts, outflows } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), change],
      }),
    );

    expect(outflows).toHaveLength(1);
    expect(outflows[0]?.sats).toBe(IN_BAND_SATS);
    expect(outflows[0]?.feeSats).toBe(SPEND_FEE_SATS);
    expect(outflows[0]?.pairingStatus).toBe("pending");
    expect(receipts.some((decision) => decision.output.id === change.id)).toBe(
      false,
    );
  });

  it("C30 — rejects the in-band change against a stored pre-version-6 gross row", () => {
    const change = makeInBandChange();
    const externalId = `wallet_a:${SPEND_TXID}`;
    const stored = makeOutflow({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
      sats: 120_000,
      feeSats: SPEND_FEE_SATS,
      occurredAt: SPEND_TIME,
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      externalId,
      txid: SPEND_TXID,
    });
    const { receipts } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), change],
        events: [stored],
      }),
    );

    expect(receipts.some((decision) => decision.output.id === change.id)).toBe(
      false,
    );
  });

  it("C30 — rejects the in-band change on a pass with no descriptor record for its wallet", () => {
    const change = makeInBandChange();
    const { receipts } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), change],
        walletSources: makeWalletSources([
          { sourceId: "wallet_b", descriptor: "descriptor_b" },
        ]),
      }),
    );

    expect(receipts.some((decision) => decision.output.id === change.id)).toBe(
      false,
    );
  });

  it("C31 — the receiving source's pass pairs the destination at zero distance", () => {
    const pending = spendingPassOutflow();
    const destination = makeReceivingOutput(IN_BAND_DESTINATION_SATS);
    const { receipts, outflows } = receivingPass(pending, [destination]);
    const receipt = transferInOf(
      receipts.find((decision) => decision.output.id === destination.id)
        ?.receipt,
    );

    expect(receipt.type).toBe("selfTransferIn");
    expect(receipt.pairingStatus).toBe("paired");
    expect(receipt.pairedEventId).toBe(pending.id);
    expect(outflows).toHaveLength(1);
    expect(outflows[0]?.pairedEventId).toBe(receipt.id);
    expect(outflows[0]?.sats).toBe(IN_BAND_SATS);
  });

  it("C33 — a sibling source writes nothing for the change while the receiving source still pairs", () => {
    const pending = spendingPassOutflow();
    const siblingChange = makeInBandChange("wallet_sibling");
    const sibling = produceWalletPassDecisions(
      passOptions({
        outputs: [
          makeSpentRow({
            id: "wallet_sibling:tx1:0",
            walletId: "wallet_sibling",
            valueSats: 120_000,
          }),
          siblingChange,
        ],
        events: [pending],
        wallet: { id: "wallet_sibling", label: "Sibling" },
        walletSources: makeWalletSources([
          { sourceId: "wallet_a", descriptor: "descriptor_a", createdAt: 1 },
          {
            sourceId: "wallet_sibling",
            descriptor: "descriptor_a",
            createdAt: 2,
          },
        ]),
      }),
    );
    const destination = makeReceivingOutput(IN_BAND_DESTINATION_SATS);
    const receiving = receivingPass(pending, [destination]);
    const receipt = transferInOf(
      receiving.receipts.find(
        (decision) => decision.output.id === destination.id,
      )?.receipt,
    );

    expect(
      sibling.receipts.some(
        (decision) => decision.output.id === siblingChange.id,
      ),
    ).toBe(false);
    expect(sibling.outflows).toEqual([]);
    expect(pending.pairingStatus).toBe("pending");
    expect(receipt.pairedEventId).toBe(pending.id);
    expect(receiving.outflows[0]?.pairedEventId).toBe(receipt.id);
  });

  it("C3 — holds the change's sats and basis while the paired outflow consumes the fee", () => {
    const acquisition: AcquisitionEvent = {
      id: "evt_funding",
      type: "acquisition",
      occurredAt: BLOCK_TIME - 1_000,
      updatedAt: 1_600_000_000_000,
      settlementCurrency: "USD",
      sats: 120_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      counterparty: null,
      externalId: "funding:0",
      txid: "funding",
      amountMinor: 6_000_000,
      basisProvenance: "recorded",
      classification: null,
    };
    const spending = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), makeChange()],
        events: [acquisition],
      }),
    );
    const [pending] = spending.outflows;

    if (pending === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    const receiving = receivingPass(pending, [makeReceivingOutput(50_000)]);
    const lots = computeLots(
      [
        acquisition,
        ...receiving.receipts.map((decision) => decision.receipt),
        ...receiving.outflows,
      ],
      FIFO_LOT_STRATEGY,
      [],
    );
    const [retained, moved] = lots.lots;

    expect(retained?.satsRemaining).toBe(69_000);
    expect(retained?.basisMinor).toBe(3_450_000);
    expect(moved?.satsRemaining).toBe(50_000);
    expect(moved?.basisMinor).toBe(2_500_000);
    expect(moved?.sourceId).toBe(RECEIVING_SOURCE.id);
    expect(lots.pendingOutflowSats).toBe(0);
  });

  it("C32 — the floor shape keeps today's candidacy and pairs its own output", () => {
    const own = makeChange({ valueSats: 125_000 });
    const { receipts, outflows } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), own],
      }),
    );
    const [outflow] = outflows;

    if (outflow === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    const receipt = transferInOf(
      receipts.find((decision) => decision.output.id === own.id)?.receipt,
    );

    expect(outflow.sats).toBe(120_000);
    expect(receipt.pairedEventId).toBe(outflow.id);
  });

  it("C1 — keeps the floor figure while the pass reports the underived spend", () => {
    const { outflows, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs: [
          makeSpentRow({ valueSats: 100_000, spentFeeSats: 500 }),
          makeChange({ valueSats: 104_500 }),
        ],
      }),
    );
    const [outflow] = outflows;

    expect(outflow?.sats).toBe(100_000);
    expect(outflow?.feeSats).toBe(500);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C2 — reports the underived spend beside an outflow that already exists", () => {
    const outputs = [
      makeSpentRow({ valueSats: 100_000, spentFeeSats: 500 }),
      makeChange({ valueSats: 104_500 }),
    ];
    const { outflows } = produceWalletPassDecisions(passOptions({ outputs }));
    const existing = outflows[0];

    if (existing === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    const second = produceWalletPassDecisions(
      passOptions({ outputs, events: [existing] }),
    );

    expect(second.outflows).toEqual([]);
    expect(second.underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C2 — reports the underived spend at a source the election does not write", () => {
    const { outflows, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs: [
          makeSpentRow({ valueSats: 100_000, spentFeeSats: 500 }),
          makeChange({ valueSats: 104_500 }),
        ],
        walletSources: makeWalletSources([
          { sourceId: "wallet_a", descriptor: "descriptor_a", createdAt: 2 },
          { sourceId: "wallet_b", descriptor: "descriptor_a", createdAt: 1 },
        ]),
      }),
    );

    expect(outflows).toEqual([]);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C15 — counts a floor-shaped transaction whose own output paired", () => {
    const own = makeChange({ valueSats: 125_000 });
    const { receipts, outflows, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 120_000 }), own],
      }),
    );
    const [outflow] = outflows;

    if (outflow === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    const receipt = transferInOf(
      receipts.find((decision) => decision.output.id === own.id)?.receipt,
    );

    expect(receipt.pairedEventId).toBe(outflow.id);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 120_000, ownSats: 125_000 },
    ]);
  });

  it("C1, C3 — pairs an own output 5 000 sats inside the band, whether a co-spend funded the spend or its spent side was never walked", () => {
    const own = makeChange({ valueSats: 104_500 });
    const { receipts, outflows, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs: [makeSpentRow({ valueSats: 100_000, spentFeeSats: 500 }), own],
      }),
    );
    const [outflow] = outflows;

    if (outflow === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    const decision = receipts.find(
      (candidate) => candidate.output.id === own.id,
    );
    const receipt = transferInOf(decision?.receipt);

    expect(decision?.action).toBe("create");
    expect(receipt.pairingStatus).toBe("paired");
    expect(receipt.sats).toBe(104_500);
    expect(receipt.pairedEventId).toBe(outflow.id);
    expect(outflow.pairingStatus).toBe("paired");
    expect(outflow.pairedEventId).toBe(receipt.id);
    expect(outflow.sats).toBe(100_000);
    expect(outflow.feeSats).toBe(500);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C2, C3 — leaves an own output 11 500 sats past the band without a decision, over the same rows", () => {
    const spent = makeSpentRow({
      valueSats: 100_000,
      spentFeeSats: 500,
      blockTime: SPEND_TIME - 2 * 86_400_000,
    });
    const own = makeChange({ valueSats: 111_000 });
    const outputs = [spent, own];
    const { receipts, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs,
        events: [hashlessSpendOutflow({ sats: 100_000, feeSats: 500 })],
      }),
    );
    const [outflow] = produceWalletSpendOutflows(spendOptions({ outputs }));

    if (outflow === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    expect(receipts.some((candidate) => candidate.output.id === own.id)).toBe(
      false,
    );
    expect(outflow.pairingStatus).toBe("pending");
    expect(outflow.pairedEventId).toBeNull();
    expect(outflow.sats).toBe(100_000);
    expect(outflow.feeSats).toBe(500);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 111_000 },
    ]);
  });

  it("C16 — puts an own output 10 300 past the band only once the elected fee is subtracted", () => {
    const spent = makeSpentRow({
      valueSats: 100_000,
      spentFeeSats: 500,
      blockTime: SPEND_TIME - 2 * 86_400_000,
    });
    const own = makeChange({ valueSats: 109_800 });
    const outputs = [spent, own];
    const { receipts, underivedSpends } = produceWalletPassDecisions(
      passOptions({
        outputs,
        events: [hashlessSpendOutflow({ sats: 100_000, feeSats: 500 })],
      }),
    );
    const [outflow] = produceWalletSpendOutflows(spendOptions({ outputs }));

    if (outflow === undefined) {
      throw new Error("expected the spending pass to write an outflow");
    }

    expect(receipts.some((candidate) => candidate.output.id === own.id)).toBe(
      false,
    );
    expect(outflow.pairingStatus).toBe("pending");
    expect(outflow.pairedEventId).toBeNull();
    expect(outflow.sats).toBe(100_000);
    expect(outflow.feeSats).toBe(500);
    expect(underivedSpends).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 109_800 },
    ]);
  });
});

describe("the output a spend itself consumed", () => {
  it("C9, C40 — leaves the consumed output's own receipt alone when no outflow is its candidate", () => {
    const funding = makeStoredReceipt({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx1:0"),
      externalId: "tx1:0",
      txid: "tx1",
      sats: 120_000,
      occurredAt: SPEND_TIME,
    });
    const decisions = produceWalletPassDecisions(
      passOptions({
        outputs: [
          makeSpentRow({ valueSats: 120_000, blockTime: SPEND_TIME }),
          makeDestination(),
        ],
        events: [funding],
      }),
    );
    const fundingDecision = decisions.receipts.find(
      (decision) => decision.output.txid === "tx1",
    );
    const destination = decisions.receipts.find(
      (decision) => decision.output.id === makeDestination().id,
    );

    expect(fundingDecision).toBeUndefined();
    expect(destination?.receipt.type).toBe("selfTransferIn");
    expect(decisions.outflows[0]?.pairingStatus).toBe("paired");
  });
});
