import { describe, expect, it } from "vitest";
import {
  type LedgerEvent,
  type SelfTransferInEvent,
  type SelfTransferOutEvent,
  selfTransferInEventSchema,
  type UnknownBasisAcquisitionEvent,
  unknownBasisAcquisitionEventSchema,
} from "../contract";
import {
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  mergeImportedEvent,
} from "../ledger";
import { makeUtxo } from "../test/chain-state";
import {
  type ProduceWalletOutputDecisionsOptions,
  produceWalletOutputDecisions,
  produceWalletPassDecisions,
  produceWalletSpendOutflows,
  redecideReceiptForGroup,
  type WalletOutputDecision,
} from "./produce";

const WINDOW_MS = 86_400_000;
const TOLERANCE_SATS = 10_000;
const NOW = 1_800_000_000_000;
const BLOCK_TIME = 1_700_000_000_000;

const walletEventId = makeLedgerEventId(
  LEDGER_EVENT_ID_NAMESPACE.wallet,
  "tx1:0",
);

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

const makeStoredReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: walletEventId,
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

const makeInbound = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  id: "inbound_1",
  type: "selfTransferIn",
  occurredAt: BLOCK_TIME,
  updatedAt: 1_600_000_000_000,
  settlementCurrency: "USD",
  sats: 50_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "source_strike",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "strike-receive-1",
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeOptions = (
  overrides: Partial<ProduceWalletOutputDecisionsOptions> = {},
): ProduceWalletOutputDecisionsOptions => ({
  outputs: [],
  events: [],
  deletedEventIds: [],
  wallet: { id: "wallet_a", label: "Cold wallet" },
  walletSources: [],
  settlementCurrency: "USD",
  windowMs: WINDOW_MS,
  toleranceSats: TOLERANCE_SATS,
  now: NOW,
  ...overrides,
});

const onlyDecision = (
  decisions: readonly WalletOutputDecision[],
): WalletOutputDecision => {
  expect(decisions).toHaveLength(1);

  const [decision] = decisions;

  if (decision === undefined) {
    throw new Error("expected one decision");
  }

  return decision;
};

const transferInOf = (decision: WalletOutputDecision): SelfTransferInEvent => {
  if (decision.receipt.type !== "selfTransferIn") {
    throw new Error(`expected a selfTransferIn, got ${decision.receipt.type}`);
  }

  return decision.receipt;
};

const applyDecisions = (
  events: readonly LedgerEvent[],
  decisions: readonly WalletOutputDecision[],
): LedgerEvent[] => {
  const byId = new Map(events.map((event) => [event.id, event] as const));

  for (const decision of decisions) {
    byId.set(decision.receipt.id, decision.receipt);

    if (decision.outflow !== null) {
      byId.set(decision.outflow.id, decision.outflow);
    }
  }

  return [...byId.values()];
};

describe("produceWalletOutputDecisions", () => {
  it("returns one receipt for a confirmed output with no candidate withdrawal", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [] }),
      ),
    );

    expect(decision.receipt).toEqual({
      id: walletEventId,
      type: "unknownBasisAcquisition",
      occurredAt: BLOCK_TIME,
      updatedAt: NOW,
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
    });
    expect(decision.outflow).toBeNull();
    expect(decision.action).toBe("create");
  });

  it("mutates neither the outputs nor the events it was given", () => {
    const outputs = [makeUtxo()];
    const events = [makeOutflow()];
    const outputsSnapshot = outputs.map((output) => ({ ...output }));
    const eventsSnapshot = events.map((event) => ({ ...event }));

    produceWalletOutputDecisions(makeOptions({ outputs, events }));

    expect(outputs).toEqual(outputsSnapshot);
    expect(events).toEqual(eventsSnapshot);
  });

  it("returns new values rather than aliases into the inputs", () => {
    const output = makeUtxo();
    const outflow = makeOutflow();
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [output], events: [outflow] }),
      ),
    );

    expect(decision.output).toEqual(output);
    expect(decision.output).not.toBe(output);
    expect(decision.outflow).not.toBe(outflow);
  });

  it("decides one outpoint once when one call carries both wallets' rows", () => {
    const walletA = makeUtxo({ id: "wallet_a:tx1:0", walletId: "wallet_a" });
    const walletB = makeUtxo({ id: "wallet_b:tx1:0", walletId: "wallet_b" });

    const forward = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [walletA, walletB], events: [] }),
      ),
    );
    const reversed = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [walletB, walletA], events: [] }),
      ),
    );

    expect(forward.receipt.id).toBe(walletEventId);
    expect(forward.receipt.sourceId).toBe("wallet_a");
    expect(reversed.receipt.id).toBe(walletEventId);
    expect(reversed.receipt.sourceId).toBe("wallet_a");
  });

  it("creates nothing for the second pass over one descriptor", () => {
    const walletA = makeUtxo({ id: "wallet_a:tx1:0", walletId: "wallet_a" });
    const walletB = makeUtxo({ id: "wallet_b:tx1:0", walletId: "wallet_b" });
    const first = onlyDecision(
      produceWalletOutputDecisions(makeOptions({ outputs: [walletA] })),
    );
    const events = applyDecisions([], [first]);

    const second = produceWalletOutputDecisions(
      makeOptions({
        outputs: [walletB],
        events,
        wallet: { id: "wallet_b", label: "Second wallet" },
      }),
    );

    expect(first.action).toBe("create");
    expect(second).toEqual([]);
  });

  it("replaces the first pass's receipt and keeps its source on the second", () => {
    const walletA = makeUtxo({ id: "wallet_a:tx1:0", walletId: "wallet_a" });
    const walletB = makeUtxo({ id: "wallet_b:tx1:0", walletId: "wallet_b" });
    const first = onlyDecision(
      produceWalletOutputDecisions(makeOptions({ outputs: [walletA] })),
    );
    const events = applyDecisions([], [first]);

    const second = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [walletB],
          events: [...events, makeOutflow()],
          wallet: { id: "wallet_b", label: "Second wallet" },
        }),
      ),
    );

    const receipt = transferInOf(second);

    expect(second.action).toBe("replace");
    expect(receipt.sourceId).toBe("wallet_a");
    expect(receipt.sourceLabel).toBe("Cold wallet");
    expect(receipt.pairedEventId).toBe("outflow_1");
  });

  it("proposes no event id the log already holds", () => {
    const stored = makeStoredReceipt();

    expect(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored] }),
      ),
    ).toEqual([]);
  });

  it("does not let a linkedEventId suppress a decision the log does not contain", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ linkedEventId: "not-in-the-log" })],
          events: [],
        }),
      ),
    );

    expect(decision.receipt.id).toBe(walletEventId);
  });

  it("does not let a null linkedEventId suppress a decision either", () => {
    expect(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ linkedEventId: null })],
          events: [makeStoredReceipt()],
        }),
      ),
    ).toEqual([]);
  });

  it("names the output row each decision came from", () => {
    const output = makeUtxo();
    const decision = onlyDecision(
      produceWalletOutputDecisions(makeOptions({ outputs: [output] })),
    );

    expect(decision.output).toEqual({
      id: "wallet_a:tx1:0",
      walletId: "wallet_a",
      addressId: "wallet_a:0:0",
      txid: "tx1",
      vout: 0,
      valueSats: 50_000,
      blockHeight: 800_000,
      blockTime: BLOCK_TIME,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    });
  });

  it("returns the same decisions for the same set in any array order", () => {
    const first = makeUtxo();
    const second = makeUtxo({ id: "wallet_a:tx2:1", txid: "tx2", vout: 1 });
    const outflow = makeOutflow();
    const options = { events: [outflow] };

    const forward = produceWalletOutputDecisions(
      makeOptions({ ...options, outputs: [first, second] }),
    );
    const reversed = produceWalletOutputDecisions(
      makeOptions({ ...options, outputs: [second, first] }),
    );

    expect(forward).toEqual(reversed);
    expect(forward).toHaveLength(2);
  });

  it("returns the same decisions for the ambiguous and re-decided cases too", () => {
    const first = makeUtxo();
    const second = makeUtxo({ id: "wallet_a:tx2:1", txid: "tx2", vout: 1 });
    const candidates = [makeOutflow(), makeOutflow({ id: "outflow_2" })];
    const receipts = [
      makeStoredReceipt(),
      makeStoredReceipt({
        id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx2:1"),
        externalId: "tx2:1",
        txid: "tx2",
      }),
    ];

    const ambiguous = produceWalletOutputDecisions(
      makeOptions({ outputs: [first, second], events: candidates }),
    );
    const ambiguousReversed = produceWalletOutputDecisions(
      makeOptions({ outputs: [second, first], events: candidates }),
    );
    const reDecided = produceWalletOutputDecisions(
      makeOptions({
        outputs: [first, second],
        events: [...receipts, makeOutflow()],
      }),
    );
    const reDecidedReversed = produceWalletOutputDecisions(
      makeOptions({
        outputs: [second, first],
        events: [...receipts, makeOutflow()],
      }),
    );

    expect(ambiguous).toEqual([]);
    expect(ambiguousReversed).toEqual([]);
    expect(reDecided).toEqual(reDecidedReversed);
    expect(reDecided).toHaveLength(1);
    expect(reDecided[0]?.action).toBe("replace");
  });

  it("decides a repeated row for one outpoint once", () => {
    const row = makeUtxo();
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [row, { ...row }] }),
    );

    expect(decisions).toHaveLength(1);
  });

  it("proposes no receipt id that is already in the log", () => {
    const events = [
      makeStoredReceipt({
        id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx1:0"),
      }),
      makeOutflow(),
    ];
    const outputs = [
      makeUtxo(),
      makeUtxo({ id: "wallet_a:tx2:1", txid: "tx2", vout: 1 }),
    ];
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs, events }),
    );
    const logIds = new Set(events.map((event) => event.id));
    const created = decisions.filter(
      (decision) => decision.action === "create",
    );

    expect(decisions).toHaveLength(2);
    expect(created).toHaveLength(1);

    for (const decision of created) {
      expect(logIds.has(decision.receipt.id)).toBe(false);
    }
  });
});

describe("an unmatched confirmed output", () => {
  it("takes sats from the output value and invents no fee", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo({ valueSats: 123_456 })] }),
      ),
    );

    expect(decision.receipt.sats).toBe(123_456);
    expect(decision.receipt.feeSats).toBeNull();
  });

  it("takes occurredAt from the stored block time with no arithmetic", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ blockTime: 1_650_000_000_123 })],
        }),
      ),
    );

    expect(decision.receipt.occurredAt).toBe(1_650_000_000_123);
    expect(decision.receipt.occurredAt).not.toBe(1_650_000_000_123_000);
    expect(decision.receipt.occurredAt).not.toBe(1_650_000_000);
  });

  it("carries the outpoint as externalId and the transaction id", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ id: "wallet_a:tx9:3", txid: "tx9", vout: 3 })],
        }),
      ),
    );

    expect(decision.receipt.externalId).toBe("tx9:3");
    expect(decision.receipt.txid).toBe("tx9");
    expect(decision.receipt.id).toBe(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx9:3"),
    );
  });

  it("names the wallet as the source", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo()],
          wallet: { id: "wallet_cold", label: "Ledger Nano" },
        }),
      ),
    );

    expect(decision.receipt.sourceId).toBe("wallet_cold");
    expect(decision.receipt.sourceLabel).toBe("Ledger Nano");
  });

  it("stores the currency the caller passes", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], settlementCurrency: "EUR" }),
      ),
    );

    expect(decision.receipt.settlementCurrency).toBe("EUR");
  });

  it("writes no basis", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(makeOptions({ outputs: [makeUtxo()] })),
    );

    if (decision.receipt.type !== "unknownBasisAcquisition") {
      throw new Error("expected an unknown-basis acquisition");
    }

    expect(decision.receipt.amountMinor).toBeNull();
    expect(decision.receipt.basisProvenance).toBe("unknown");
    expect(decision.receipt.classification).toBeNull();
    expect(
      unknownBasisAcquisitionEventSchema.safeParse(decision.receipt).success,
    ).toBe(true);
  });

  it("invents no copy and stamps the pass time", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(makeOptions({ outputs: [makeUtxo()] })),
    );

    expect(decision.receipt.description).toBeNull();
    expect(decision.receipt.note).toBeNull();
    expect(decision.receipt.counterparty).toBeNull();
    expect(decision.receipt.updatedAt).toBe(NOW);
  });
});

describe("a confirmed output with one candidate withdrawal", () => {
  it("becomes a paired selfTransferIn carrying the outpoint", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [makeOutflow()] }),
      ),
    );

    expect(decision.receipt).toEqual({
      id: walletEventId,
      type: "selfTransferIn",
      occurredAt: BLOCK_TIME,
      updatedAt: NOW,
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
      pairingStatus: "paired",
      pairedEventId: "outflow_1",
    });
    expect(decision.action).toBe("create");
    expect(selfTransferInEventSchema.safeParse(decision.receipt).success).toBe(
      true,
    );
  });

  it("takes its sats from the output, not from the withdrawal", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ valueSats: 49_000 })],
          events: [makeOutflow({ sats: 50_000, feeSats: 1_000 })],
        }),
      ),
    );

    expect(decision.receipt.sats).toBe(49_000);
    expect(decision.receipt.feeSats).toBeNull();
  });

  it("pairs an output whose plausible set shrank to one unclaimed withdrawal", () => {
    const earlier = makeUtxo({ blockTime: BLOCK_TIME });
    const later = makeUtxo({
      id: "wallet_a:tx2:1",
      txid: "tx2",
      vout: 1,
      blockTime: BLOCK_TIME + WINDOW_MS,
    });
    const both = makeOutflow({ occurredAt: BLOCK_TIME + 12 * 60 * 60 * 1000 });
    const laterOnly = makeOutflow({
      id: "outflow_2",
      occurredAt: BLOCK_TIME + 30 * 60 * 60 * 1000,
    });

    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [later, earlier], events: [both, laterOnly] }),
    );

    expect(
      decisions.map((decision) => {
        const receipt = transferInOf(decision);

        return [decision.output.txid, receipt.type, receipt.pairedEventId];
      }),
    ).toEqual([
      ["tx1", "selfTransferIn", "outflow_1"],
      ["tx2", "selfTransferIn", "outflow_2"],
    ]);
  });

  it("updates the existing outflow in the same decision", () => {
    const outflow = makeOutflow({
      settlementCurrency: "EUR",
      description: "Withdrawal to cold storage",
      note: "Keep",
      counterparty: "Self",
      externalId: "strike-send-1",
      txid: "tx1",
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [outflow] }),
      ),
    );

    expect(decision.outflow).toEqual({
      id: "outflow_1",
      type: "selfTransferOut",
      occurredAt: BLOCK_TIME,
      updatedAt: NOW,
      settlementCurrency: "EUR",
      sats: 50_000,
      feeSats: 0,
      description: "Withdrawal to cold storage",
      note: "Keep",
      sourceId: "source_strike",
      sourceLabel: "Strike",
      counterparty: "Self",
      externalId: "strike-send-1",
      txid: "tx1",
      pairingStatus: "paired",
      pairedEventId: walletEventId,
    });
  });

  it("creates no second event for the outflow", () => {
    const outflow = makeOutflow();
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo()], events: [outflow] }),
    );

    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.outflow?.id).toBe(outflow.id);
    expect(
      decisions.filter((decision) => decision.outflow !== null),
    ).toHaveLength(1);
  });

  it("never pairs one outflow with two receipts", () => {
    const outflow = makeOutflow();
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [
          makeUtxo(),
          makeUtxo({ id: "wallet_a:tx2:1", txid: "tx2", vout: 1 }),
        ],
        events: [outflow],
      }),
    );
    const paired = decisions.filter((decision) => decision.outflow !== null);
    const claimedIds = paired.map((decision) =>
      decision.receipt.type === "selfTransferIn"
        ? decision.receipt.pairedEventId
        : null,
    );

    expect(paired).toHaveLength(1);
    expect(new Set(claimedIds).size).toBe(1);
    expect(decisions).toHaveLength(2);
  });

  it("gives a displaced output its ordinary receipt", () => {
    const earlier = makeUtxo({ blockTime: BLOCK_TIME - 1_000 });
    const later = makeUtxo({
      id: "wallet_a:tx2:1",
      txid: "tx2",
      vout: 1,
      blockTime: BLOCK_TIME,
    });

    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [later, earlier], events: [makeOutflow()] }),
    );

    expect(decisions).toHaveLength(2);
    expect(decisions[0]?.output.id).toBe("wallet_a:tx1:0");
    expect(decisions[0]?.receipt.type).toBe("selfTransferIn");
    expect(decisions[1]?.output.id).toBe("wallet_a:tx2:1");
    expect(decisions[1]?.receipt.type).toBe("unknownBasisAcquisition");
    expect(decisions[1]?.outflow).toBeNull();
  });
});

describe("a tombstoned receipt", () => {
  it("C6 — writes no receipt whose id a tombstone holds on the create path", () => {
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo()], deletedEventIds: [walletEventId] }),
    );

    expect(decisions).toEqual([]);
  });

  it("C6 — suppresses a replaced receipt and keeps the outflow it would have paired with", () => {
    const earlier = makeUtxo({ blockTime: BLOCK_TIME - 1_000 });
    const later = makeUtxo({
      id: "wallet_a:tx2:1",
      txid: "tx2",
      vout: 1,
      blockTime: BLOCK_TIME,
    });
    const laterReceipt = makeStoredReceipt({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx2:1"),
      externalId: "tx2:1",
      txid: "tx2",
    });
    const pass = produceWalletPassDecisions(
      makeOptions({
        outputs: [later, earlier],
        events: [makeStoredReceipt(), laterReceipt, makeOutflow()],
        deletedEventIds: [walletEventId],
      }),
    );

    expect(pass.receipts).toEqual([]);
    expect(pass.outflows.map((outflow) => outflow.id)).toEqual(["outflow_1"]);
  });
});

describe("an ambiguous output", () => {
  it("yields nothing and leaves both outflows untouched", () => {
    const first = makeOutflow();
    const second = makeOutflow({ id: "outflow_2" });
    const events = [first, second];

    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo()], events }),
    );

    expect(decisions).toEqual([]);
    expect(events).toEqual([makeOutflow(), makeOutflow({ id: "outflow_2" })]);
  });

  it("re-evaluates the output when the candidate set changes", () => {
    const first = makeOutflow();
    const output = makeUtxo();

    const ambiguous = produceWalletOutputDecisions(
      makeOptions({
        outputs: [output],
        events: [first, makeOutflow({ id: "outflow_2" })],
      }),
    );
    const resolved = produceWalletOutputDecisions(
      makeOptions({ outputs: [output], events: [first] }),
    );

    expect(ambiguous).toEqual([]);
    expect(onlyDecision(resolved).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(resolved).output.linkedEventId).toBeNull();
  });
});

describe("an unconfirmed output", () => {
  it("yields nothing for an output the chain has not confirmed", () => {
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ blockHeight: null, blockTime: null })],
        events: [makeOutflow()],
      }),
    );

    expect(decisions).toEqual([]);
  });

  it("requires both the block height and the block time", () => {
    const heightOnly = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ blockTime: null })],
        events: [makeOutflow()],
      }),
    );
    const timeOnly = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ blockHeight: null })],
        events: [makeOutflow()],
      }),
    );

    expect(heightOnly).toEqual([]);
    expect(timeOnly).toEqual([]);
  });

  it("treats zero as a real block height and block time", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ blockHeight: 0, blockTime: 0 })],
        }),
      ),
    );

    expect(decision.receipt.occurredAt).toBe(0);
  });
});

describe("candidate selection", () => {
  it("accepts a pending or unpaired withdrawal with no link, and no other status", () => {
    const paired = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [
          makeOutflow({ pairingStatus: "paired", pairedEventId: "other" }),
        ],
      }),
    );
    const unpaired = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [makeOutflow({ pairingStatus: "unpaired" })],
      }),
    );
    const dismissed = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [makeOutflow({ pairingStatus: "dismissed" })],
      }),
    );
    const linkedButPending = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [makeOutflow({ pairedEventId: "other" })],
      }),
    );
    const pendingInbound = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo()], events: [makeInbound()] }),
    );

    expect(onlyDecision(paired).receipt.type).toBe("unknownBasisAcquisition");
    expect(onlyDecision(unpaired).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(unpaired).outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: walletEventId,
      updatedAt: NOW,
    });
    expect(onlyDecision(dismissed).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
    expect(onlyDecision(linkedButPending).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
    expect(onlyDecision(pendingInbound).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
  });

  it("writes nothing over an event that carries the claim", () => {
    const claimingInflow = makeInbound({
      id: walletEventId,
      externalId: "tx1:0",
      txid: "tx1",
      pairingStatus: "dismissed",
      pairedEventId: null,
    });
    const claimedOutflow = makeOutflow({
      pairingStatus: "dismissed",
      pairedEventId: null,
    });
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [claimingInflow, claimedOutflow],
      }),
    );
    const control = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [makeStoredReceipt(), makeOutflow()],
      }),
    );

    expect(onlyDecision(control).receipt.id).toBe(walletEventId);
    expect(onlyDecision(control).action).toBe("replace");
    expect(decisions).toEqual([]);
  });

  it("pairs no output to a declared outflow while the same window pairs a pending one", () => {
    const output = makeUtxo();

    const pending = produceWalletOutputDecisions(
      makeOptions({ outputs: [output], events: [makeOutflow()] }),
    );
    const declared = produceWalletOutputDecisions(
      makeOptions({
        outputs: [output],
        events: [makeOutflow({ pairingStatus: "disposed" })],
      }),
    );

    expect(onlyDecision(pending).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(declared).receipt.type).toBe("unknownBasisAcquisition");
  });

  it("does not require the withdrawal to share the wallet's source", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo()],
          events: [makeOutflow({ sourceId: "some_exchange" })],
        }),
      ),
    );

    expect(decision.receipt.type).toBe("selfTransferIn");
  });

  it("takes the window and the tolerance as parameters", () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME + 7_200_000 });

    const tooWide = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [outflow],
        windowMs: 3_600_000,
      }),
    );
    const wideEnough = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [outflow],
        windowMs: 7_200_000,
      }),
    );

    expect(onlyDecision(tooWide).receipt.type).toBe("unknownBasisAcquisition");
    expect(onlyDecision(wideEnough).receipt.type).toBe("selfTransferIn");
  });

  it("matches inside a symmetric, inclusive window", () => {
    const before = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [makeOutflow({ occurredAt: BLOCK_TIME })],
      }),
    );
    const atEitherEdge = [BLOCK_TIME - WINDOW_MS, BLOCK_TIME + WINDOW_MS].map(
      (occurredAt) =>
        produceWalletOutputDecisions(
          makeOptions({
            outputs: [makeUtxo()],
            events: [makeOutflow({ occurredAt })],
          }),
        ),
    );
    const beyondEitherEdge = [
      BLOCK_TIME - WINDOW_MS - 1,
      BLOCK_TIME + WINDOW_MS + 1,
    ].map((occurredAt) =>
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo()],
          events: [makeOutflow({ occurredAt })],
        }),
      ),
    );

    expect(onlyDecision(before).receipt.type).toBe("selfTransferIn");

    for (const decisions of atEitherEdge) {
      expect(onlyDecision(decisions).receipt.type).toBe("selfTransferIn");
    }

    for (const decisions of beyondEitherEdge) {
      expect(onlyDecision(decisions).receipt.type).toBe(
        "unknownBasisAcquisition",
      );
    }
  });

  it("matches on the amount net of fees within an inclusive tolerance", () => {
    const atTolerance = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ valueSats: 50_000 })],
        events: [makeOutflow({ sats: 60_000, feeSats: null })],
      }),
    );
    const beyondTolerance = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ valueSats: 50_000 })],
        events: [makeOutflow({ sats: 60_001, feeSats: null })],
      }),
    );
    const netOfFee = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ valueSats: 50_000 })],
        events: [makeOutflow({ sats: 60_500, feeSats: 500 })],
      }),
    );
    const zeroFee = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ valueSats: 60_000 })],
        events: [makeOutflow({ sats: 60_000, feeSats: 0 })],
      }),
    );
    const nullFee = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ valueSats: 60_000 })],
        events: [makeOutflow({ sats: 60_000, feeSats: null })],
      }),
    );

    expect(onlyDecision(atTolerance).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(beyondTolerance).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
    expect(onlyDecision(netOfFee).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(zeroFee).receipt.type).toBe("selfTransferIn");
    expect(onlyDecision(nullFee).receipt.type).toBe("selfTransferIn");
  });

  it("treats two equal-hash outflows as ambiguous for each output of one transaction", () => {
    const decided = produceWalletOutputDecisions(
      makeOptions({
        outputs: [
          makeUtxo({ txid: "tx_out", vout: 0, valueSats: 40_000 }),
          makeUtxo({ txid: "tx_out", vout: 1, valueSats: 60_000 }),
        ],
        events: [
          makeOutflow({
            id: "outflow_a",
            txid: "tx_out",
            sats: 40_000,
            sourceId: "wallet_a",
            sourceLabel: "Cold wallet",
          }),
          makeOutflow({
            id: "outflow_b",
            txid: "tx_out",
            sats: 60_000,
            sourceId: "wallet_a",
            sourceLabel: "Cold wallet",
          }),
        ],
        walletSources: [
          { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
        ],
      }),
    );

    expect(decided).toEqual([]);
  });

  it("reads the figure for a transaction the wallet holds no row of", () => {
    const decided = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo({ walletId: "wallet_b" })],
        events: [
          makeOutflow({
            id: "outflow_a",
            txid: "tx1",
            sourceId: "wallet_a",
            sourceLabel: "Cold wallet",
          }),
        ],
        walletSources: [
          { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
        ],
      }),
    );

    expect(onlyDecision(decided).receipt.type).toBe("selfTransferIn");
  });

  it("writes one outflow for a transaction that spent two outputs", () => {
    const txid = "aa".repeat(32);
    const outflows = produceWalletSpendOutflows({
      outputs: [
        makeUtxo({
          vout: 0,
          spentByTxid: txid,
          spentBlockHeight: 800_000,
          spentBlockTime: BLOCK_TIME,
          spentFeeSats: 1_000,
        }),
        makeUtxo({
          vout: 1,
          spentByTxid: txid,
          spentBlockHeight: 800_001,
          spentBlockTime: BLOCK_TIME + 1_000,
          spentFeeSats: 1_000,
        }),
      ],
      events: [],
      deletedEventIds: [],
      wallet: { id: "wallet_a", label: "Cold wallet" },
      walletSources: [
        { sourceId: "wallet_a", descriptor: "shared", createdAt: 1 },
      ],
      settlementCurrency: "USD",
      now: NOW,
    });

    expect(outflows).toHaveLength(1);
    expect(outflows[0]?.sats).toBe(100_000);
    expect(outflows[0]?.feeSats).toBe(1_000);
  });

  it("re-decides an untouched receipt only", () => {
    const receipt = makeStoredReceipt();
    const decided = redecideReceiptForGroup(receipt, NOW);

    expect(decided).toMatchObject({
      id: receipt.id,
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: null,
      updatedAt: NOW,
    });
    expect(
      redecideReceiptForGroup({ ...receipt, amountMinor: 1_000 }, NOW),
    ).toBeNull();
  });

  it("pairs equal non-null transaction hashes outside the window and tolerance", () => {
    const output = makeUtxo({ txid: "tx_hash", valueSats: 50_000 });

    for (const occurredAt of [
      BLOCK_TIME + 10 * WINDOW_MS,
      BLOCK_TIME - 10 * WINDOW_MS,
    ]) {
      const outflow = makeOutflow({
        txid: "tx_hash",
        occurredAt,
        sats: 500_000,
      });
      const decision = onlyDecision(
        produceWalletOutputDecisions(
          makeOptions({ outputs: [output], events: [outflow] }),
        ),
      );

      expect(decision.receipt.type).toBe("selfTransferIn");
      expect(transferInOf(decision).pairedEventId).toBe(outflow.id);
    }
  });

  it("refuses unequal non-null transaction hashes inside the window and tolerance", () => {
    const output = makeUtxo({ txid: "tx_hash" });
    const outflow = makeOutflow({
      txid: "a-different-txid",
      externalId: "another-external-id",
      description: "Sent to cold storage",
      counterparty: "Bob",
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [output], events: [outflow] }),
      ),
    );

    expect(decision.receipt.type).toBe("unknownBasisAcquisition");
    expect(decision.outflow).toBeNull();
  });

  it("falls back to the inclusive window and tolerance when the transaction hash is null", () => {
    const output = makeUtxo({ txid: "tx_band" });
    const decide = (outflow: Partial<SelfTransferOutEvent>) =>
      onlyDecision(
        produceWalletOutputDecisions(
          makeOptions({
            outputs: [output],
            events: [makeOutflow({ txid: null, ...outflow })],
          }),
        ),
      );

    expect(decide({ occurredAt: BLOCK_TIME + WINDOW_MS }).receipt.type).toBe(
      "selfTransferIn",
    );
    expect(
      decide({ occurredAt: BLOCK_TIME + WINDOW_MS + 1 }).receipt.type,
    ).toBe("unknownBasisAcquisition");
    expect(decide({ sats: 60_000, feeSats: null }).receipt.type).toBe(
      "selfTransferIn",
    );
    expect(decide({ sats: 60_001, feeSats: null }).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
  });

  it("keeps the spentByTxid exclusion for a hash-equal output", () => {
    const txid = "tx_spent_hash";
    const output = makeUtxo({ txid, spentByTxid: txid });
    const outflow = makeOutflow({
      txid,
      sats: 500_000,
      occurredAt: BLOCK_TIME + 10 * WINDOW_MS,
    });
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [output], events: [outflow] }),
    );

    expect(decisions).toEqual([]);
    expect(outflow.pairingStatus).toBe("pending");
    expect(outflow.pairedEventId).toBeNull();
  });

  it("keeps the own-output net-shape exclusion for a hash-equal output", () => {
    const txid = "tx_net_hash";
    const ownChange = makeUtxo({
      id: "wallet_a:tx_net_hash:1",
      txid,
      vout: 1,
      valueSats: 50_000,
    });
    const spentRow = makeUtxo({
      id: "wallet_a:tx_prev:0",
      txid: "tx_prev",
      vout: 0,
      valueSats: 100_000,
      spentByTxid: txid,
      spentBlockHeight: 800_001,
      spentBlockTime: BLOCK_TIME,
      spentFeeSats: 1_000,
    });
    const outflow = makeOutflow({
      txid,
      sourceId: "wallet_a",
      sourceLabel: "Cold wallet",
      sats: 500_000,
      occurredAt: BLOCK_TIME + 10 * WINDOW_MS,
    });
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [ownChange, spentRow], events: [outflow] }),
    );

    expect(
      decisions.map((decision) => [
        decision.output.id,
        decision.receipt.type,
        decision.outflow,
      ]),
    ).toEqual([["wallet_a:tx_prev:0", "unknownBasisAcquisition", null]]);
    expect(outflow.pairingStatus).toBe("pending");
    expect(outflow.pairedEventId).toBeNull();
  });

  it("writes nothing when two equal-hash outflows match one output", () => {
    const txid = "tx_hash";
    const first = makeOutflow({ id: "outflow_1", txid });
    const second = makeOutflow({ id: "outflow_2", txid });
    const events = [first, second];
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo({ txid })], events }),
    );

    expect(decisions).toEqual([]);
    expect(events.map((event) => event.pairingStatus)).toEqual([
      "pending",
      "pending",
    ]);
    expect(events.map((event) => event.pairedEventId)).toEqual([null, null]);
  });

  it("reopens a sealed outflow for a hash-equal output outside the bands", () => {
    const txid = "tx_hash";
    const stored = makeStoredReceipt({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx_hash:0"),
      externalId: "tx_hash:0",
      txid,
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo({ txid })],
          events: [
            stored,
            makeOutflow({
              id: "outflow_far",
              pairingStatus: "unpaired",
              txid,
              occurredAt: BLOCK_TIME + 10 * WINDOW_MS,
            }),
          ],
        }),
      ),
    );

    expect(decision.action).toBe("replace");
    expect(decision.receipt.type).toBe("selfTransferIn");
    expect(decision.outflow).toMatchObject({
      id: "outflow_far",
      pairingStatus: "paired",
      pairedEventId: stored.id,
    });
  });

  it("leaves a pending outflow pending and writes no unpaired", () => {
    const output = makeUtxo();
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME + 30 * WINDOW_MS });
    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [output], events: [outflow] }),
    );

    expect(onlyDecision(decisions).receipt.type).toBe(
      "unknownBasisAcquisition",
    );
    expect(onlyDecision(decisions).outflow).toBeNull();
    expect(outflow.pairingStatus).toBe("pending");
    expect(JSON.stringify(decisions)).not.toContain("unpaired");
  });
});

describe("re-deciding the producer's own receipt", () => {
  it("replaces an untouched receipt in place", () => {
    const stored = makeStoredReceipt({
      occurredAt: 1_600_000_000_000,
      sats: 51_000,
      feeSats: 250,
      description: "Cold storage",
      note: "Gift from Alice",
      counterparty: "Alice",
      sourceId: "wallet_original",
      sourceLabel: "Original wallet",
      settlementCurrency: "EUR",
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored, makeOutflow()] }),
      ),
    );

    expect(decision.action).toBe("replace");
    expect(decision.output).toEqual(makeUtxo());
    expect(decision.receipt).toEqual({
      id: walletEventId,
      type: "selfTransferIn",
      occurredAt: 1_600_000_000_000,
      updatedAt: NOW,
      settlementCurrency: "EUR",
      sats: 51_000,
      feeSats: 250,
      description: "Cold storage",
      note: "Gift from Alice",
      sourceId: "wallet_original",
      sourceLabel: "Original wallet",
      counterparty: "Alice",
      externalId: "tx1:0",
      txid: "tx1",
      pairingStatus: "paired",
      pairedEventId: "outflow_1",
    });
    expect(decision.receipt).not.toHaveProperty("amountMinor");
    expect(decision.receipt).not.toHaveProperty("basisProvenance");
    expect(decision.receipt).not.toHaveProperty("classification");
    expect(selfTransferInEventSchema.safeParse(decision.receipt).success).toBe(
      true,
    );
    expect(decision.outflow).toEqual({
      ...makeOutflow(),
      pairingStatus: "paired",
      pairedEventId: walletEventId,
      updatedAt: NOW,
    });
  });

  it("re-decides a stored unknown-basis receipt into a pair when the matching outflow lands later", () => {
    const stored = makeStoredReceipt({ note: "Scanned first" });
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME + 3_600_000 });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored, outflow] }),
      ),
    );

    expect(decision.action).toBe("replace");
    expect(decision.receipt).toMatchObject({
      id: walletEventId,
      type: "selfTransferIn",
      note: "Scanned first",
      pairingStatus: "paired",
      pairedEventId: "outflow_1",
      updatedAt: NOW,
    });
    expect(decision.outflow).toEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: walletEventId,
      updatedAt: NOW,
    });
  });

  it("reopens a sealed outflow when a re-decidable receipt matches on amount", () => {
    const stored = makeStoredReceipt({
      occurredAt: 1_600_000_000_000,
      sats: 51_000,
      feeSats: 250,
      description: "Cold storage",
      note: "Gift from Alice",
      counterparty: "Alice",
      sourceId: "wallet_original",
      sourceLabel: "Original wallet",
      settlementCurrency: "EUR",
    });
    const sealed = makeOutflow({
      pairingStatus: "unpaired",
      updatedAt: 1_650_000_000_000,
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored, sealed] }),
      ),
    );

    expect(decision.action).toBe("replace");
    expect(decision.receipt).toEqual({
      id: walletEventId,
      type: "selfTransferIn",
      occurredAt: 1_600_000_000_000,
      updatedAt: NOW,
      settlementCurrency: "EUR",
      sats: 51_000,
      feeSats: 250,
      description: "Cold storage",
      note: "Gift from Alice",
      sourceId: "wallet_original",
      sourceLabel: "Original wallet",
      counterparty: "Alice",
      externalId: "tx1:0",
      txid: "tx1",
      pairingStatus: "paired",
      pairedEventId: "outflow_1",
    });
    expect(decision.outflow).toEqual({
      ...sealed,
      pairingStatus: "paired",
      pairedEventId: walletEventId,
      updatedAt: NOW,
    });
  });

  it("writes nothing for a reopened outflow with more than one candidate", () => {
    const pending = makeOutflow({ id: "outflow_pending" });
    const sealed = makeOutflow({
      id: "outflow_sealed",
      pairingStatus: "unpaired",
    });
    const events = [makeStoredReceipt(), pending, sealed];

    const decisions = produceWalletOutputDecisions(
      makeOptions({ outputs: [makeUtxo()], events }),
    );

    expect(decisions).toEqual([]);
    expect(events).toEqual([
      makeStoredReceipt(),
      makeOutflow({ id: "outflow_pending" }),
      makeOutflow({ id: "outflow_sealed", pairingStatus: "unpaired" }),
    ]);
  });

  it("keeps a note or counterparty and still re-decides", () => {
    const stored = makeStoredReceipt({
      note: "Check the amount",
      counterparty: "Alice",
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored, makeOutflow()] }),
      ),
    );

    expect(decision.action).toBe("replace");
    expect(decision.receipt.note).toBe("Check the amount");
    expect(decision.receipt.counterparty).toBe("Alice");
  });

  it("skips the output once the user has decided what the receipt was", () => {
    const decided: Partial<UnknownBasisAcquisitionEvent>[] = [
      { amountMinor: 5_000_000 },
      { amountMinor: 5_000_000, basisProvenance: "user" },
      { basisProvenance: "estimated" },
      { basisProvenance: "recorded" },
      { basisProvenance: "paired" },
      { classification: "gift" },
    ];

    for (const overrides of decided) {
      const decisions = produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo()],
          events: [makeStoredReceipt(overrides), makeOutflow()],
        }),
      );

      expect(decisions).toEqual([]);
    }
  });

  it("skips an event it did not produce", () => {
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [makeUtxo()],
        events: [
          {
            id: walletEventId,
            type: "acquisition",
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
            amountMinor: 5_000_000,
            basisProvenance: "user",
            classification: null,
          },
          makeOutflow(),
        ],
      }),
    );

    expect(decisions).toEqual([]);
  });

  it("pairs the outflow with the replacement only", () => {
    const earlier = makeUtxo({ blockTime: BLOCK_TIME - 1_000 });
    const later = makeUtxo({
      id: "wallet_a:tx2:1",
      txid: "tx2",
      vout: 1,
      blockTime: BLOCK_TIME,
    });
    const laterReceipt = makeStoredReceipt({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx2:1"),
      externalId: "tx2:1",
      txid: "tx2",
    });
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [later, earlier],
        events: [makeStoredReceipt(), laterReceipt, makeOutflow()],
      }),
    );

    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.action).toBe("replace");
    expect(decisions[0]?.output.id).toBe("wallet_a:tx1:0");
    expect(decisions[0]?.outflow?.id).toBe("outflow_1");
  });

  it("C40 — re-decides a spent output's untouched receipt when the candidate did not consume it", () => {
    const stored = makeStoredReceipt();
    const spentElsewhere = makeUtxo({
      spentByTxid: "another-spend",
      spentBlockHeight: 800_005,
      spentBlockTime: BLOCK_TIME + 5_000,
      spentFeeSats: 400,
    });
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [spentElsewhere],
          events: [stored, makeOutflow()],
        }),
      ),
    );

    const receipt = transferInOf(decision);

    expect(decision.action).toBe("replace");
    expect(receipt.id).toBe(walletEventId);
    expect(receipt.pairedEventId).toBe("outflow_1");
    expect(decision.outflow?.pairedEventId).toBe(walletEventId);
  });

  it("is idempotent across passes", () => {
    const events = [makeStoredReceipt(), makeOutflow()];
    const outputs = [makeUtxo()];
    const first = produceWalletOutputDecisions(
      makeOptions({ outputs, events }),
    );
    const applied = applyDecisions(events, first);
    const second = produceWalletOutputDecisions(
      makeOptions({ outputs, events: applied }),
    );
    const withoutCandidate = produceWalletOutputDecisions(
      makeOptions({
        outputs,
        events: applied.filter((event) => event.id !== "outflow_1"),
      }),
    );

    expect(first).toHaveLength(1);
    expect(second).toEqual([]);
    expect(withoutCandidate).toEqual([]);
  });

  it("emits nothing when the untouched receipt now has two candidates", () => {
    const stored = makeStoredReceipt();
    const events = [stored, makeOutflow(), makeOutflow({ id: "outflow_2" })];

    expect(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events }),
      ),
    ).toEqual([]);
    expect(stored.type).toBe("unknownBasisAcquisition");
    expect(stored.amountMinor).toBeNull();
  });

  it("keeps the receipt's currency whatever the pass was created under", () => {
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({
          outputs: [makeUtxo()],
          events: [
            makeStoredReceipt({ settlementCurrency: "EUR" }),
            makeOutflow(),
          ],
          settlementCurrency: "USD",
        }),
      ),
    );

    expect(decision.receipt.settlementCurrency).toBe("EUR");
  });

  it("keeps each receipt's own currency", () => {
    const first = makeStoredReceipt({ settlementCurrency: "EUR" });
    const second = makeStoredReceipt({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx2:1"),
      externalId: "tx2:1",
      txid: "tx2",
      sats: 70_000,
      settlementCurrency: "USD",
    });
    const decisions = produceWalletOutputDecisions(
      makeOptions({
        outputs: [
          makeUtxo(),
          makeUtxo({
            id: "wallet_a:tx2:1",
            txid: "tx2",
            vout: 1,
            valueSats: 70_000,
          }),
        ],
        events: [
          first,
          second,
          makeOutflow(),
          makeOutflow({ id: "outflow_2", sats: 70_000 }),
        ],
        settlementCurrency: "EUR",
      }),
    );
    const currencies = decisions.map(
      (decision) => decision.receipt.settlementCurrency,
    );

    expect(decisions).toHaveLength(2);
    expect(currencies).toEqual(["EUR", "USD"]);
  });

  it("has no path through the re-import merge", () => {
    const stored = makeStoredReceipt();
    const decision = onlyDecision(
      produceWalletOutputDecisions(
        makeOptions({ outputs: [makeUtxo()], events: [stored, makeOutflow()] }),
      ),
    );

    expect(mergeImportedEvent(stored, decision.receipt, NOW)).toEqual({
      event: stored,
      changed: false,
    });
  });
});
