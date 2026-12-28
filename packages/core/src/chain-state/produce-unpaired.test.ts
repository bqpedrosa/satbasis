import { describe, expect, it } from "vitest";
import type {
  AcquisitionEvent,
  Address,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import { DEMO_WALLET_DESCRIPTOR } from "../fixtures";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import {
  type ChainWalk,
  completedChainWalk,
  deriveChain,
  initialGapWalk,
  UNUSED_ADDRESS_GAP,
} from "../wallet";
import { makeAddressId } from "./identity";
import { observeAddress } from "./observe";
import {
  isReDecidableReceipt,
  type ProduceUnpairedOutflowDecisionsOptions,
  produceUnpairedOutflowDecisions,
  produceWalletPassDecisions,
  type WalletEvidence,
} from "./produce";
import type { ChainStateUtxo } from "./row";

const WINDOW_MS = 86_400_000;
const TOLERANCE_SATS = 10_000;
const NOW = 1_800_000_000_000;
const BLOCK_TIME = 1_700_000_000_000;
const BOUND = BLOCK_TIME + WINDOW_MS;
const DESCRIPTOR_ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;
const OWN_SOURCE = "src_strike";
const WALLET_ID = "src_wallet";
const EXCHANGE_ID = "src_exchange";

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
  sourceId: OWN_SOURCE,
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "strike-send-1",
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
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
  sourceId: EXCHANGE_ID,
  sourceLabel: "Coinbase",
  counterparty: null,
  externalId: "coinbase-receive-1",
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeAcquisition = (
  id: string,
  occurredAt: number,
  sourceId: string,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats: 900_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel: "Exchange",
  counterparty: null,
  externalId: `${id}-external`,
  txid: null,
  amountMinor: 1_000,
  basisProvenance: "recorded",
  classification: null,
});

const makeUnpricedReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: "receipt_1",
  type: "unknownBasisAcquisition",
  occurredAt: BLOCK_TIME + 1_000,
  updatedAt: 1_600_000_000_000,
  settlementCurrency: "USD",
  sats: 50_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: EXCHANGE_ID,
  sourceLabel: "Coinbase",
  counterparty: null,
  externalId: "coinbase-receipt-1",
  txid: null,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

const makeEstimatedReceipt = (
  output: ChainStateUtxo,
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => {
  const externalId = `${output.txid}:${output.vout}`;

  return makeUnpricedReceipt({
    id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, externalId),
    occurredAt: output.blockTime ?? 0,
    sats: output.valueSats,
    externalId,
    txid: output.txid,
    amountMinor: 1_000,
    basisProvenance: "estimated",
    ...overrides,
  });
};

const makeSource = (overrides: Partial<Source> = {}): Source => ({
  id: WALLET_ID,
  createdAt: 1,
  updatedAt: 1,
  kind: "wallet",
  label: "Cold wallet",
  status: "active",
  lastSyncedAt: BOUND,
  lastError: null,
  ...overrides,
});

const ownSource = (overrides: Partial<Source> = {}): Source =>
  makeSource({ id: OWN_SOURCE, kind: "strike", label: "Strike", ...overrides });

const walletSource = (overrides: Partial<Source> = {}): Source =>
  makeSource(overrides);

const makeOutput = (
  txid: string,
  vout: number,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: `${WALLET_ID}:${txid}:${vout}`,
  walletId: WALLET_ID,
  addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  txid,
  vout,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: BLOCK_TIME,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

const makeAddress = (
  walletId: string,
  chain: Address["chain"],
  index: number,
  used: boolean,
): Address => ({
  id: makeAddressId({ walletId, chain, index }),
  walletId,
  chain,
  index,
  address: `bc1q${walletId}x${chain}x${index}`,
  derivationPath: `m/84'/0'/0'/${chain}/${index}`,
  used,
});

const provenAddresses = (walletId: string): Address[] => [
  ...Array.from({ length: UNUSED_ADDRESS_GAP }, (_unused, index) =>
    makeAddress(walletId, 0, index, false),
  ),
  ...Array.from({ length: UNUSED_ADDRESS_GAP }, (_unused, index) =>
    makeAddress(walletId, 1, index, false),
  ),
];

const provenWallet = (
  walletId: string,
  outputs: readonly ChainStateUtxo[] = [],
): WalletEvidence => ({
  walletId,
  addresses: provenAddresses(walletId),
  outputs,
});

const makeOptions = (
  overrides: Partial<ProduceUnpairedOutflowDecisionsOptions> = {},
): ProduceUnpairedOutflowDecisionsOptions => ({
  events: [makeOutflow()],
  sources: [ownSource(), walletSource()],
  wallets: [provenWallet(WALLET_ID)],
  walletSources: [],
  windowMs: WINDOW_MS,
  withholdWindowMs: WINDOW_MS,
  toleranceSats: TOLERANCE_SATS,
  gapLimit: UNUSED_ADDRESS_GAP,
  now: NOW,
  ...overrides,
});

const decide = (
  overrides: Partial<ProduceUnpairedOutflowDecisionsOptions> = {},
): SelfTransferOutEvent[] =>
  produceUnpairedOutflowDecisions(makeOptions(overrides));

const withWalletAddresses = (
  addresses: readonly Address[],
  overrides: Partial<ProduceUnpairedOutflowDecisionsOptions> = {},
): Partial<ProduceUnpairedOutflowDecisionsOptions> => ({
  wallets: [{ walletId: WALLET_ID, addresses, outputs: [] }],
  ...overrides,
});

const withOutputs = (
  outputs: readonly ChainStateUtxo[],
): Partial<ProduceUnpairedOutflowDecisionsOptions> => ({
  wallets: [provenWallet(WALLET_ID, outputs)],
});

const deepFreeze = <Value>(value: Value): Value => {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
};

const walkRows = (walletId: string, walk: ChainWalk): Address[] =>
  walk.addresses.map((row) => ({
    ...row,
    id: makeAddressId({ walletId, chain: row.chain, index: row.index }),
    walletId,
  }));

const evidenceFromWalks = (
  walletId: string,
  external: ChainWalk,
  internal: ChainWalk,
): WalletEvidence => ({
  walletId,
  addresses: [...walkRows(walletId, external), ...walkRows(walletId, internal)],
  outputs: [],
});

const CONSOLIDATION_SEND_SATS = 100_000;
const CONSOLIDATION_OUTPUT_SATS = 300_000;

const consolidationOutflows = (): SelfTransferOutEvent[] =>
  Array.from({ length: 6 }, (_unused, index) =>
    makeOutflow({
      id: `outflow_${index}`,
      occurredAt: BLOCK_TIME - index * 1_000,
      sats: CONSOLIDATION_SEND_SATS,
      externalId: `strike-send-${index}`,
    }),
  );

const consolidationOutputs = (): ChainStateUtxo[] => [
  makeOutput("tx_consolidated", 0, {
    valueSats: CONSOLIDATION_OUTPUT_SATS,
    blockTime: BLOCK_TIME + 1_000,
  }),
  makeOutput("tx_consolidated", 1, {
    valueSats: CONSOLIDATION_OUTPUT_SATS,
    blockTime: BLOCK_TIME + 1_000,
  }),
];

const consolidationReceipts = (events: readonly LedgerEvent[]): LedgerEvent[] =>
  produceWalletPassDecisions({
    outputs: consolidationOutputs(),
    events,
    deletedEventIds: [],
    wallet: { id: WALLET_ID, label: "Cold wallet" },
    walletSources: [],
    settlementCurrency: "USD",
    windowMs: WINDOW_MS,
    toleranceSats: TOLERANCE_SATS,
    now: NOW,
  }).receipts.map((decision) => decision.receipt);

describe("produceUnpairedOutflowDecisions", () => {
  it("C1 — is pure, stamps `now` and reads its four parameters", () => {
    const frozen = deepFreeze(makeOptions());

    const decisions = produceUnpairedOutflowDecisions(frozen);

    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.updatedAt).toBe(NOW);
    expect(frozen.events).toEqual([makeOutflow()]);
    expect(frozen.sources).toHaveLength(2);

    const stampedAt = BLOCK_TIME + 1_000;
    const sourceAt = (): Source[] => [
      ownSource(),
      walletSource({ lastSyncedAt: stampedAt }),
    ];

    expect(decide({ windowMs: 1_000, sources: sourceAt() })).toHaveLength(1);
    expect(decide({ windowMs: 1_001, sources: sourceAt() })).toHaveLength(0);

    const output = makeOutput("tx_edge", 0, {
      valueSats: 60_000,
      blockTime: BLOCK_TIME,
    });

    expect(decide(withOutputs([output]))).toHaveLength(0);
    expect(
      decide({ ...withOutputs([output]), toleranceSats: 9_999 }),
    ).toHaveLength(1);

    expect(decide({ gapLimit: UNUSED_ADDRESS_GAP + 1 })).toHaveLength(0);
    expect(decide({ gapLimit: UNUSED_ADDRESS_GAP - 1 })).toHaveLength(1);

    const insideWithholdBand = makeInbound({
      sats: 300_000,
      occurredAt: BLOCK_TIME + 1_000,
    });

    expect(
      decide({ events: [makeOutflow(), insideWithholdBand] }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow(), insideWithholdBand],
        withholdWindowMs: 0,
      }),
    ).toHaveLength(1);
  });

  it("withholds the verdict while an unclaimed receipt sits inside the withhold band", () => {
    const receipt = makeInbound({ occurredAt: BLOCK_TIME + 2 * WINDOW_MS });

    expect(
      decide({
        events: [makeOutflow(), receipt],
        withholdWindowMs: 2 * WINDOW_MS,
      }),
    ).toHaveLength(0);
    expect(
      decide({ events: [makeOutflow(), receipt], withholdWindowMs: WINDOW_MS }),
    ).toHaveLength(1);
  });

  it("withholds a receipt no amount could pair", () => {
    const unpayable = makeInbound({
      sats: 300_000,
      occurredAt: BLOCK_TIME + 1_000,
    });

    expect(decide({ events: [makeOutflow(), unpayable] })).toHaveLength(0);
  });

  it("blocks on a receipt outside the pair window but inside the withhold band, and only there", () => {
    const at = (offset: number): SelfTransferInEvent =>
      makeInbound({ occurredAt: BLOCK_TIME + offset });
    const band = 2 * WINDOW_MS;

    expect(
      decide({
        events: [makeOutflow(), at(WINDOW_MS + 1)],
        withholdWindowMs: band,
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow(), at(band)],
        withholdWindowMs: band,
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow(), at(band + 1)],
        withholdWindowMs: band,
      }),
    ).toHaveLength(1);
  });

  it("emits nothing while a source has not reached the window, whatever sits in the withhold band", () => {
    const band = 2 * WINDOW_MS;
    const insideBand = makeInbound({
      sats: 300_000,
      occurredAt: BLOCK_TIME + band - 1,
    });
    const shortOfWindow = (): Source[] => [
      ownSource(),
      walletSource({ lastSyncedAt: BOUND - 1 }),
    ];

    expect(
      decide({
        events: [makeOutflow(), insideBand],
        sources: shortOfWindow(),
        withholdWindowMs: band,
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow()],
        sources: shortOfWindow(),
        withholdWindowMs: band,
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow(), insideBand],
        withholdWindowMs: band,
      }),
    ).toHaveLength(0);
    expect(
      decide({ events: [makeOutflow()], withholdWindowMs: band }),
    ).toHaveLength(1);
  });

  it("does not seal an outflow unpaired while a re-decidable receipt matches on amount", () => {
    const band = 14 * WINDOW_MS;
    const matching = makeUnpricedReceipt({
      occurredAt: BLOCK_TIME + band + WINDOW_MS,
      sats: 50_000,
    });
    const outsideTolerance = makeUnpricedReceipt({
      occurredAt: BLOCK_TIME + band + WINDOW_MS,
      sats: 90_000,
    });

    expect(
      decide({
        events: [makeOutflow(), matching],
        withholdWindowMs: band,
      }),
    ).toEqual([]);
    expect(
      decide({
        events: [makeOutflow(), outsideTolerance],
        withholdWindowMs: band,
      }),
    ).toMatchObject([{ id: "outflow_1", pairingStatus: "unpaired" }]);
  });

  it("withholds only for a receipt the group panel could claim", () => {
    const band = 2 * WINDOW_MS;
    const outsidePairWindow = BLOCK_TIME + WINDOW_MS + 1_000;
    const notReceipts = [
      makeAcquisition("evt_acquisition", outsidePairWindow, EXCHANGE_ID),
      makeInbound({
        id: "inbound_unpaired",
        pairingStatus: "unpaired",
        occurredAt: outsidePairWindow,
      }),
      makeInbound({
        id: "inbound_dismissed",
        pairingStatus: "dismissed",
        occurredAt: outsidePairWindow,
      }),
      makeInbound({
        id: "inbound_paired",
        pairingStatus: "paired",
        pairedEventId: "outflow_1",
        occurredAt: outsidePairWindow,
      }),
      makeInbound({
        id: "inbound_grouped",
        pairingStatus: "paired",
        pairedEventId: null,
        occurredAt: outsidePairWindow,
      }),
      makeUnpricedReceipt({
        id: "receipt_priced",
        amountMinor: 1_000,
        occurredAt: outsidePairWindow,
      }),
    ];

    for (const event of notReceipts) {
      expect(
        decide({ events: [makeOutflow(), event], withholdWindowMs: band }),
      ).toHaveLength(1);
    }

    expect(
      decide({
        events: [makeOutflow(), makeOutflow({ id: "outflow_2" })],
        withholdWindowMs: band,
      }),
    ).toHaveLength(2);
  });

  it("withholds an arrival at the outflow's own source", () => {
    expect(
      decide({
        events: [
          makeOutflow(),
          makeInbound({
            sourceId: OWN_SOURCE,
            externalId: "strike-receive-1",
            occurredAt: BLOCK_TIME + 1_000,
          }),
        ],
      }),
    ).toHaveLength(0);
  });

  it("reads an unclaimed receipt from its own pairing fields", () => {
    const groupedMember = makeInbound({
      id: "inbound_grouped",
      pairingStatus: "paired",
      pairedEventId: null,
      sats: 300_000,
      occurredAt: BLOCK_TIME + 1_000,
    });
    const ungrouped = makeInbound({
      id: "inbound_pending",
      pairingStatus: "pending",
      pairedEventId: null,
      sats: 300_000,
      occurredAt: BLOCK_TIME + 1_000,
    });

    expect(decide({ events: [makeOutflow(), groupedMember] })).toHaveLength(1);
    expect(decide({ events: [makeOutflow(), ungrouped] })).toHaveLength(0);
  });

  it("writes nothing for a withheld outflow and answers the same twice", () => {
    const options = deepFreeze(
      makeOptions({
        events: [
          makeOutflow(),
          makeInbound({ occurredAt: BLOCK_TIME + 1_000 }),
        ],
      }),
    );

    const first = produceUnpairedOutflowDecisions(options);
    const second = produceUnpairedOutflowDecisions(options);

    expect(first).toEqual([]);
    expect(second).toEqual(first);
    expect(options.events).toEqual([
      makeOutflow(),
      makeInbound({ occurredAt: BLOCK_TIME + 1_000 }),
    ]);
  });

  it("withholds the unpaired verdict while a stored estimated receipt still holds the coins", () => {
    const output = makeOutput("tx_asserted", 0, {
      valueSats: 400_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
    });
    const outflow = makeOutflow();
    const receipt = makeEstimatedReceipt(output);

    expect(receipt.occurredAt - outflow.occurredAt).toBeGreaterThan(WINDOW_MS);
    expect(Math.abs(receipt.sats - outflow.sats)).toBeGreaterThan(
      TOLERANCE_SATS,
    );

    expect(
      decide({
        ...withOutputs([output]),
        events: [outflow, receipt],
      }),
    ).toHaveLength(0);
  });

  it("writes the outflow unpaired once the estimated receipt is no longer stored", () => {
    const output = makeOutput("tx_asserted", 0, {
      valueSats: 400_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
    });
    const options = deepFreeze(
      makeOptions({
        ...withOutputs([output]),
        events: [makeOutflow()],
      }),
    );

    const first = produceUnpairedOutflowDecisions(options);
    const second = produceUnpairedOutflowDecisions(options);

    expect(first).toHaveLength(1);
    expect(first[0]?.pairingStatus).toBe("unpaired");
    expect(first[0]?.updatedAt).toBe(NOW);
    expect(second).toEqual(first);
  });

  it("does not withhold for a receipt that is not asserted, or for an output this outflow spent or itself produced", () => {
    const output = makeOutput("tx_asserted", 0, {
      valueSats: 400_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
    });

    expect(
      decide({
        ...withOutputs([output]),
        events: [
          makeOutflow(),
          makeEstimatedReceipt(output, {
            amountMinor: null,
            basisProvenance: "unknown",
          }),
        ],
        withholdWindowMs: 0,
      }),
    ).toHaveLength(1);

    const spentByTheOutflow = makeOutput("tx_spent", 1, {
      valueSats: 400_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
      spentByTxid: "tx_spent",
    });

    expect(
      decide({
        ...withOutputs([spentByTheOutflow]),
        events: [
          makeOutflow({ txid: "tx_spent" }),
          makeEstimatedReceipt(spentByTheOutflow),
        ],
        withholdWindowMs: 0,
      }),
    ).toHaveLength(1);

    const ownChange = makeOutput("tx_net", 0, {
      valueSats: 40_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
    });
    const spentRow = makeOutput("tx_spent", 0, {
      valueSats: 100_000,
      spentByTxid: "tx_net",
      spentFeeSats: 1_000,
    });

    expect(
      decide({
        ...withOutputs([spentRow, ownChange]),
        events: [
          makeOutflow({ sourceId: WALLET_ID, txid: "tx_net" }),
          makeAcquisition("evt_strike_newest", BOUND, OWN_SOURCE),
          makeEstimatedReceipt(ownChange),
        ],
        withholdWindowMs: 0,
      }),
    ).toHaveLength(1);
  });

  it("withholds for a receipt no withhold band reaches", () => {
    const output = makeOutput("tx_asserted", 0, {
      valueSats: 400_000,
      blockTime: BLOCK_TIME + 5 * WINDOW_MS,
    });

    expect(
      decide({
        ...withOutputs([output]),
        events: [makeOutflow(), makeEstimatedReceipt(output)],
        withholdWindowMs: 0,
      }),
    ).toHaveLength(0);
  });

  it("leaves six pending outflows pending beside a two-output consolidation", () => {
    const outflows = consolidationOutflows();
    const receipts = consolidationReceipts(outflows);

    expect(receipts).toHaveLength(2);
    expect(receipts.every((receipt) => isReDecidableReceipt(receipt))).toBe(
      true,
    );
    expect(decide({ events: [...outflows, ...receipts] })).toHaveLength(0);
  });

  it("decides the same six outflows once no receipt is stored", () => {
    const outflows = consolidationOutflows();
    const decisions = decide({ events: outflows });

    expect(decisions).toHaveLength(6);
    expect(decisions.map((decision) => decision.id)).toEqual(
      outflows.map((outflow) => outflow.id),
    );
    expect(decisions).toEqual(
      outflows.map((outflow) => ({
        ...outflow,
        pairingStatus: "unpaired",
        updatedAt: NOW,
      })),
    );
  });

  it("C2 — never revisits a paired or unpaired outflow, nor another event type", () => {
    const paired = makeOutflow({
      id: "outflow_paired",
      pairingStatus: "paired",
      pairedEventId: "inbound_paired",
    });
    const pairedGroupMember = makeOutflow({
      id: "outflow_group",
      pairingStatus: "paired",
      pairedEventId: null,
    });
    const unpaired = makeOutflow({
      id: "outflow_unpaired",
      pairingStatus: "unpaired",
    });
    const dismissed = makeOutflow({
      id: "outflow_dismissed",
      pairingStatus: "dismissed",
    });

    expect(
      decide({
        events: [
          paired,
          pairedGroupMember,
          unpaired,
          dismissed,
          makeAcquisition("evt_purchase", BLOCK_TIME, OWN_SOURCE),
          makeInbound({ sats: 900_000 }),
        ],
      }),
    ).toHaveLength(0);
    expect(decide({ events: [dismissed] })).toHaveLength(0);
    expect(
      decide({ events: [makeOutflow({ id: "outflow_pending" })] }),
    ).toHaveLength(1);
  });

  it("emits no unpaired decision for a declared outflow", () => {
    const declared = makeOutflow({
      id: "outflow_declared",
      pairingStatus: "disposed",
    });
    const pending = makeOutflow({ id: "outflow_pending" });

    expect(
      decide({ events: [declared, pending] }).map((event) => event.id),
    ).toEqual(["outflow_pending"]);
  });

  it("C3 — accounts a wallet only by a stored walk that proves the gap on both chains", () => {
    expect(decide()).toHaveLength(1);

    const externalShort = provenAddresses(WALLET_ID).filter(
      (address) =>
        address.chain !== 0 || address.index < UNUSED_ADDRESS_GAP - 1,
    );
    const internalMissing = provenAddresses(WALLET_ID).filter(
      (address) => address.chain !== 1,
    );
    const usedTop = provenAddresses(WALLET_ID).map((address) =>
      address.chain === 0 && address.index === UNUSED_ADDRESS_GAP - 1
        ? { ...address, used: true }
        : address,
    );

    expect(decide(withWalletAddresses(externalShort))).toHaveLength(0);
    expect(decide(withWalletAddresses(internalMissing))).toHaveLength(0);
    expect(decide(withWalletAddresses([]))).toHaveLength(0);
    expect(decide(withWalletAddresses(usedTop))).toHaveLength(0);
    expect(
      decide({
        sources: [ownSource(), walletSource({ lastSyncedAt: null })],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        sources: [ownSource(), walletSource({ lastSyncedAt: BOUND - 1 })],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        sources: [
          ownSource(),
          walletSource({ status: "error", lastSyncedAt: BOUND }),
        ],
      }),
    ).toHaveLength(1);
    expect(
      decide({
        events: [{ ...makeOutflow(), sourceId: null, sourceLabel: null }],
        sources: [ownSource(), walletSource()],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [{ ...makeOutflow(), sourceId: null, sourceLabel: null }],
        sources: [walletSource()],
      }),
    ).toHaveLength(1);
  });

  it("C4 — accounts an exchange only by its newest row, never its import stamp", () => {
    const exchange = (lastSyncedAt: number | null): Source =>
      makeSource({
        id: EXCHANGE_ID,
        kind: "coinbase",
        label: "Coinbase",
        lastSyncedAt,
      });
    const sources = (stamp: number | null): Source[] => [
      ownSource(),
      exchange(stamp),
    ];

    expect(
      decide({
        sources: sources(BOUND),
        wallets: [],
        events: [
          makeOutflow(),
          makeAcquisition("evt_newest", BOUND, EXCHANGE_ID),
        ],
      }),
    ).toHaveLength(1);
    expect(
      decide({ sources: sources(BOUND), wallets: [], events: [makeOutflow()] }),
    ).toHaveLength(0);
    expect(
      decide({
        sources: sources(BOUND),
        wallets: [],
        events: [
          makeOutflow(),
          makeAcquisition("evt_short", BOUND - 1, EXCHANGE_ID),
        ],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        sources: sources(BOUND + 1_000),
        wallets: [],
        events: [
          makeOutflow(),
          makeAcquisition("evt_short", BOUND - 1, EXCHANGE_ID),
        ],
      }),
    ).toHaveLength(0);
  });

  it("C5 — lets a manual source neither account nor block, and keeps its inbound a candidate", () => {
    const manual = makeSource({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
      lastSyncedAt: null,
    });
    const sources = [...makeOptions().sources, manual];

    expect(decide({ sources })).toHaveLength(1);
    expect(
      decide({
        sources,
        events: [makeOutflow(), makeInbound({ sourceId: "src_manual" })],
      }),
    ).toHaveLength(0);
  });

  it("C6 — produces no decision without a source in the accounting set", () => {
    expect(decide({ sources: [ownSource()], wallets: [] })).toHaveLength(0);
    expect(decide({ sources: [], wallets: [] })).toHaveLength(0);
  });

  it("C7 — writes `unpaired` and `updatedAt` on the outflow alone", () => {
    const outflow = makeOutflow({ feeSats: null, txid: "aa".repeat(32) });

    const decisions = decide({ events: [outflow] });

    expect(decisions).toEqual([
      { ...outflow, pairingStatus: "unpaired", updatedAt: NOW },
    ]);
    expect(decisions[0]?.pairedEventId).toBeNull();
    expect(decisions.map((decision) => decision.type)).toEqual([
      "selfTransferOut",
    ]);
  });

  it("C8 — leaves the outflow pending while a candidate exists", () => {
    const atWindowEdge = makeOutput("tx_window", 0, {
      valueSats: 50_000,
      blockTime: BLOCK_TIME + WINDOW_MS,
    });
    const pastWindow = makeOutput("tx_late", 0, {
      valueSats: 50_000,
      blockTime: BLOCK_TIME + WINDOW_MS + 1,
    });

    expect(decide(withOutputs([atWindowEdge]))).toHaveLength(0);
    expect(decide(withOutputs([pastWindow]))).toHaveLength(1);
    expect(
      decide(withOutputs([atWindowEdge, makeOutput("tx_second", 0)])),
    ).toHaveLength(0);
    expect(
      decide(
        withOutputs([makeOutput("tx_unconfirmed", 0, { blockHeight: null })]),
      ),
    ).toHaveLength(1);

    expect(
      decide({
        events: [makeOutflow({ occurredAt: 0 })],
        sources: [ownSource(), walletSource({ lastSyncedAt: WINDOW_MS })],
        wallets: [
          provenWallet(WALLET_ID, [
            makeOutput("tx_genesis", 0, {
              blockHeight: 0,
              blockTime: 0,
              valueSats: 50_000,
            }),
          ]),
        ],
      }),
    ).toHaveLength(0);
  });

  it("uses the transaction hash as the primary wallet-output candidate key", () => {
    const txid = "tx_hash";
    const hashEqualOutsideBands = makeOutput(txid, 0, {
      valueSats: 500_000,
      blockTime: BLOCK_TIME + 10 * WINDOW_MS,
    });
    const hashMismatchInsideBands = makeOutput("tx_other", 0, {
      valueSats: 50_000,
      blockTime: BLOCK_TIME,
    });

    expect(
      decide({
        ...withOutputs([hashEqualOutsideBands]),
        events: [makeOutflow({ txid })],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        ...withOutputs([hashMismatchInsideBands]),
        events: [makeOutflow({ txid })],
      }),
    ).toHaveLength(1);
  });

  it("C9 — decides independently of input order and never rewrites an unpaired row", () => {
    const options = makeOptions({
      events: [
        makeOutflow({ id: "outflow_b", occurredAt: BLOCK_TIME - 1_000 }),
        makeOutflow({ id: "outflow_a", occurredAt: BLOCK_TIME }),
      ],
    });
    const decisions = produceUnpairedOutflowDecisions(options);
    const reversed = produceUnpairedOutflowDecisions({
      ...options,
      events: [...options.events].reverse(),
      wallets: [
        {
          walletId: WALLET_ID,
          addresses: [...provenAddresses(WALLET_ID)].reverse(),
          outputs: [],
        },
      ],
    });

    expect(decisions).toHaveLength(2);
    expect(decisions.map((decision) => decision.id)).toEqual([
      "outflow_a",
      "outflow_b",
    ]);
    expect(reversed).toEqual(decisions);
    expect(
      decide({ events: [...produceUnpairedOutflowDecisions(makeOptions())] }),
    ).toHaveLength(0);

    const stored = makeOutflow({
      id: "outflow_unpaired",
      pairingStatus: "unpaired",
      updatedAt: 1_500_000_000_000,
    });

    expect(decide({ events: [stored] })).toHaveLength(0);
    expect(stored.updatedAt).toBe(1_500_000_000_000);
  });

  it("C10 — a source added after the verdict does not revert it", () => {
    const decided = produceUnpairedOutflowDecisions(makeOptions());

    expect(decided).toHaveLength(1);
    expect(
      decide({
        events: [...decided],
        sources: [
          ownSource(),
          walletSource(),
          walletSource({ id: "src_added_wallet", label: "Added wallet" }),
        ],
        wallets: [provenWallet(WALLET_ID), provenWallet("src_added_wallet")],
      }),
    ).toHaveLength(0);
  });

  it("C11 — inherits the candidate rule: confirmed outputs and another source's inbound", () => {
    expect(decide({ events: [makeOutflow(), makeInbound()] })).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow(), makeInbound({ pairingStatus: "unpaired" })],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [
          makeOutflow(),
          makeInbound({
            sourceId: OWN_SOURCE,
            externalId: "strike-receive-1",
            occurredAt: BLOCK_TIME - 1,
          }),
        ],
      }),
    ).toHaveLength(1);

    const txid = "aa".repeat(32);
    const spentRow = makeOutput("tx_prev", 0, {
      valueSats: 100_000,
      spentByTxid: txid,
      spentFeeSats: 1_000,
    });

    expect(
      decide({
        events: [makeOutflow({ txid })],
        wallets: [
          provenWallet(WALLET_ID, [
            makeOutput("tx_prev", 0, { spentByTxid: txid }),
          ]),
        ],
      }),
    ).toHaveLength(1);

    const walletSpend = (
      sats: number,
      changeSats: number,
    ): Partial<ProduceUnpairedOutflowDecisionsOptions> => ({
      events: [
        makeOutflow({ sourceId: WALLET_ID, txid, sats, feeSats: 1_000 }),
        makeAcquisition("evt_strike_newest", BOUND, OWN_SOURCE),
      ],
      wallets: [
        provenWallet(WALLET_ID, [
          makeOutput(txid, 1, { valueSats: changeSats }),
          spentRow,
        ]),
      ],
    });

    expect(decide(walletSpend(50_000, 50_000))).toHaveLength(1);
    expect(decide(walletSpend(100_000, 99_000))).toHaveLength(0);

    expect(
      decide({
        events: [makeOutflow({ feeSats: null })],
        toleranceSats: 0,
        wallets: [provenWallet(WALLET_ID, [makeOutput("tx_net", 0)])],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        events: [makeOutflow({ feeSats: 1_000 })],
        toleranceSats: 0,
        wallets: [provenWallet(WALLET_ID, [makeOutput("tx_gross", 0)])],
      }),
    ).toHaveLength(1);
  });

  it("C11 — compares a co-spend's later outflow at its gross sats", () => {
    const txid = "aa".repeat(32);
    const coSpend = [
      makeOutflow({ id: "outflow_a", txid, sats: 40_000, feeSats: 20_000 }),
      makeOutflow({ id: "outflow_b", txid, sats: 60_000, feeSats: 20_000 }),
    ];

    expect(
      decide({
        events: [
          ...coSpend,
          makeInbound({
            txid,
            sats: 60_000,
            externalId: "coinbase-receive-1",
            occurredAt: BLOCK_TIME - 1,
          }),
        ],
      }).map((event) => event.id),
    ).toEqual(["outflow_a"]);
    expect(
      decide({
        events: [
          ...coSpend,
          makeInbound({
            txid,
            sats: 49_000,
            externalId: "coinbase-receive-1",
            occurredAt: BLOCK_TIME - 1,
          }),
        ],
      }).map((event) => event.id),
    ).toEqual(["outflow_a", "outflow_b"]);
  });

  it("reads the newest of several rows an exchange reported", () => {
    const exchange = (lastSyncedAt: number | null): Source =>
      makeSource({
        id: EXCHANGE_ID,
        kind: "coinbase",
        label: "Coinbase",
        lastSyncedAt,
      });

    expect(
      decide({
        sources: [ownSource(), exchange(null)],
        wallets: [],
        events: [
          makeOutflow(),
          makeAcquisition("evt_a", BOUND - 1_000, EXCHANGE_ID),
          makeAcquisition("evt_b", BOUND, EXCHANGE_ID),
        ],
      }),
    ).toHaveLength(1);
  });

  it("accounts no wallet whose gap limit is not a positive integer", () => {
    const output = makeOutput("tx_edge", 0, {
      valueSats: 50_000,
      blockTime: BLOCK_TIME,
    });

    for (const gapLimit of [0, -1, 1.5]) {
      expect(
        decide({ gapLimit, wallets: [provenWallet(WALLET_ID, [output])] }),
      ).toHaveLength(0);
    }
  });

  it("C16 — derives the walk's own outcome for a fixed row set", () => {
    const internal = deriveChain(DESCRIPTOR_ACCOUNT, 1, {});
    const cases = [
      { usedIndices: [], limit: undefined, state: "complete" },
      {
        usedIndices: [UNUSED_ADDRESS_GAP - 1],
        limit: undefined,
        state: "limitReachedBoundaryUsed",
      },
      {
        usedIndices: [UNUSED_ADDRESS_GAP - 1],
        limit: 100,
        state: "complete",
      },
      {
        usedIndices: [0],
        limit: undefined,
        state: "limitReachedBoundaryUnused",
      },
    ] as const;

    for (const entry of cases) {
      const external = deriveChain(DESCRIPTOR_ACCOUNT, 0, {
        usedIndices: [...entry.usedIndices],
        limit: entry.limit,
      });

      expect(external.state).toBe(entry.state);
      expect(
        decide({
          wallets: [evidenceFromWalks(WALLET_ID, external, internal)],
        }),
      ).toHaveLength(external.state === "complete" ? 1 : 0);
    }

    expect(
      decide({
        wallets: [
          evidenceFromWalks(
            WALLET_ID,
            deriveChain(DESCRIPTOR_ACCOUNT, 0, {}),
            deriveChain(DESCRIPTOR_ACCOUNT, 1, { usedIndices: [0] }),
          ),
        ],
      }),
    ).toHaveLength(0);
  });

  it("C8 — a chain whose walk stopped short leaves the outflow pending, and a proven gap decides it", () => {
    const internal = deriveChain(DESCRIPTOR_ACCOUNT, 1, {});
    const stoppedExternal = completedChainWalk(
      0,
      deriveChain(DESCRIPTOR_ACCOUNT, 0, { limit: 5 }).addresses,
      initialGapWalk(),
      true,
    );
    const provenExternal = deriveChain(DESCRIPTOR_ACCOUNT, 0, {});

    expect(stoppedExternal.state).toBe("inconclusive");
    expect(
      decide({
        wallets: [evidenceFromWalks(WALLET_ID, stoppedExternal, internal)],
      }),
    ).toHaveLength(0);
    expect(
      decide({
        wallets: [evidenceFromWalks(WALLET_ID, provenExternal, internal)],
      }),
    ).toHaveLength(1);
  });

  it("C17 — a later narrower walk does not downgrade a complete wallet", () => {
    const deeper = deriveChain(DESCRIPTOR_ACCOUNT, 0, {
      usedIndices: [UNUSED_ADDRESS_GAP - 1],
      limit: 100,
    });
    const narrower = deriveChain(DESCRIPTOR_ACCOUNT, 0, {
      usedIndices: [UNUSED_ADDRESS_GAP - 1],
    });
    const internal = deriveChain(DESCRIPTOR_ACCOUNT, 1, {});
    const merged = new Map<number, Address>(
      walkRows(WALLET_ID, deeper).map((row) => [row.index, row]),
    );

    for (const row of walkRows(WALLET_ID, narrower)) {
      merged.set(row.index, observeAddress(merged.get(row.index), row));
    }

    expect(narrower.state).toBe("limitReachedBoundaryUsed");
    expect(
      decide({
        wallets: [
          {
            walletId: WALLET_ID,
            addresses: [...merged.values(), ...walkRows(WALLET_ID, internal)],
            outputs: [],
          },
        ],
      }),
    ).toHaveLength(1);
    expect(
      Math.max(
        ...[...merged.values()]
          .filter((row) => row.chain === 0)
          .map((row) => row.index),
      ),
    ).toBe(UNUSED_ADDRESS_GAP * 2 - 1);
  });
});
