import { describe, expect, it } from "vitest";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import { makeUtxo } from "../test/chain-state";
import {
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { produceWalletOutputDecisions } from "./produce";
import { deriveUnlinkedOutputs } from "./unlinked-outputs";

const WALLET = "wallet_a";
const SPEND_TXID = "spend1";
const SPEND_TIME = 1_700_000_060_000;
const RECEIPT_ID = "evt_receipt";

const receipt = (id = RECEIPT_ID) => makeUnknownBasisAcquisition({ id });

const spendOutflow = makeOutflow({ id: "evt_spend_out" });

const fundingRow = makeUtxo({
  id: "wallet_a:tx_fund:0",
  txid: "tx_fund",
  spentByTxid: SPEND_TXID,
  spentBlockHeight: 800_010,
  spentBlockTime: SPEND_TIME,
  spentFeeSats: 1_000,
  linkedEventId: "evt_spend_out",
});

const changeRow = makeUtxo({
  id: `wallet_a:${SPEND_TXID}:1`,
  txid: SPEND_TXID,
  vout: 1,
  valueSats: 40_000,
  blockHeight: 800_010,
  blockTime: SPEND_TIME,
  linkedEventId: null,
});

describe("deriveUnlinkedOutputs", () => {
  it("reports the stored, confirmed outputs of a wallet the ledger never linked, and neither a change nor an unconfirmed output", () => {
    const undecided = makeUtxo({
      id: "wallet_a:tx_new:0",
      txid: "tx_new",
      valueSats: 20_000,
      linkedEventId: null,
    });

    const result = deriveUnlinkedOutputs({
      outputs: [fundingRow, changeRow, undecided],
      events: [spendOutflow],
      deletedEventIds: [],
    });

    expect(result).toEqual([{ walletId: WALLET, count: 1, sats: 20_000 }]);
  });

  it("leaves out a self-transfer's own output, as the producer's flat spend set does", () => {
    const fundingEventId = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.wallet,
      "tx_self_fund:0",
    );
    const funding = makeUtxo({
      id: "wallet_a:tx_self_fund:0",
      txid: "tx_self_fund",
      valueSats: 50_000,
      spentByTxid: "tx_self_spend",
      spentBlockHeight: 800_010,
      spentBlockTime: SPEND_TIME,
      spentFeeSats: 1_000,
      linkedEventId: fundingEventId,
    });
    const ownOutput = makeUtxo({
      id: "wallet_a:tx_self_spend:1",
      txid: "tx_self_spend",
      vout: 1,
      valueSats: 49_000,
      blockHeight: 800_010,
      blockTime: SPEND_TIME,
      linkedEventId: null,
    });
    const events = [
      makeUnknownBasisAcquisition({
        id: fundingEventId,
        externalId: "tx_self_fund:0",
        txid: "tx_self_fund",
      }),
    ];
    const produceOptions = {
      outputs: [funding, ownOutput],
      events,
      deletedEventIds: [],
      wallet: { id: WALLET, label: "Wallet A" },
      walletSources: [],
      settlementCurrency: "EUR",
      windowMs: 86_400_000,
      toleranceSats: 10_000,
      now: SPEND_TIME,
    } as const;

    expect(produceWalletOutputDecisions(produceOptions)).toEqual([]);
    expect(
      deriveUnlinkedOutputs({
        outputs: produceOptions.outputs,
        events,
        deletedEventIds: [],
      }),
    ).toEqual([]);
  });

  it("reports an output an ambiguous candidate set left undecided", () => {
    const undecided = makeUtxo({
      id: "wallet_a:tx_ambiguous:0",
      txid: "tx_ambiguous",
      valueSats: 30_000,
      blockTime: 1_700_000_000_000,
      linkedEventId: null,
    });
    const events = [
      makeOutflow({
        id: "evt_out_one",
        sats: 30_000,
        occurredAt: 1_700_000_000_000,
      }),
      makeOutflow({
        id: "evt_out_two",
        sats: 30_000,
        occurredAt: 1_700_000_000_000,
      }),
    ];

    expect(
      produceWalletOutputDecisions({
        outputs: [undecided],
        events,
        deletedEventIds: [],
        wallet: { id: WALLET, label: "Wallet A" },
        walletSources: [],
        settlementCurrency: "EUR",
        windowMs: 86_400_000,
        toleranceSats: 10_000,
        now: SPEND_TIME,
      }),
    ).toEqual([]);

    const result = deriveUnlinkedOutputs({
      outputs: [undecided],
      events,
      deletedEventIds: [],
    });

    expect(result).toEqual([{ walletId: WALLET, count: 1, sats: 30_000 }]);
  });

  it("skips an unconfirmed output on either null block field", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_a:tx_mempool_height:0",
          txid: "tx_mempool_height",
          blockHeight: null,
          blockTime: 1_700_000_000_000,
        }),
        makeUtxo({
          id: "wallet_a:tx_mempool_time:0",
          txid: "tx_mempool_time",
          blockHeight: 800_000,
          blockTime: null,
        }),
      ],
      events: [],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("counts a link to a tombstone as decided", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_a:tx_deleted:0",
          txid: "tx_deleted",
          linkedEventId: "evt_deleted",
        }),
      ],
      events: [],
      deletedEventIds: ["evt_deleted"],
    });

    expect(result).toEqual([]);
  });

  it("reports a link that resolves to neither an event nor a tombstone", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_a:tx_dangling:0",
          txid: "tx_dangling",
          valueSats: 12_345,
          linkedEventId: "evt_gone",
        }),
      ],
      events: [receipt()],
      deletedEventIds: [],
    });

    expect(result).toEqual([{ walletId: WALLET, count: 1, sats: 12_345 }]);
  });

  it("sums the valueSats of every undecided output into one count and one figure", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_a:tx_one:0",
          txid: "tx_one",
          valueSats: 10_000,
        }),
        makeUtxo({
          id: "wallet_a:tx_two:0",
          txid: "tx_two",
          valueSats: 20_000,
        }),
        makeUtxo({
          id: "wallet_a:tx_three:0",
          txid: "tx_three",
          valueSats: 30_000,
        }),
      ],
      events: [],
      deletedEventIds: [],
    });

    expect(result).toEqual([{ walletId: WALLET, count: 3, sats: 60_000 }]);
  });

  it("emits no entry for a wallet whose every confirmed output is decided", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_a:tx_one:0",
          txid: "tx_one",
          valueSats: 10_000,
          linkedEventId: "evt_one",
        }),
        makeUtxo({
          id: "wallet_a:tx_two:0",
          txid: "tx_two",
          valueSats: 20_000,
          linkedEventId: "evt_two",
        }),
      ],
      events: [
        makeUnknownBasisAcquisition({ id: "evt_one" }),
        makeInflow({ id: "evt_two" }),
      ],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("returns the same verdict twice and mutates neither the rows nor their arrays", () => {
    const outputs = [
      fundingRow,
      changeRow,
      makeUtxo({ linkedEventId: "evt_gone" }),
    ];
    const events = [spendOutflow, receipt()];
    const deletedEventIds = ["evt_deleted"];
    const before = structuredClone({ outputs, events, deletedEventIds });

    const first = deriveUnlinkedOutputs({ outputs, events, deletedEventIds });
    const second = deriveUnlinkedOutputs({ outputs, events, deletedEventIds });

    expect(second).toEqual(first);
    expect({ outputs, events, deletedEventIds }).toEqual(before);
    expect(outputs).toEqual(before.outputs);
  });

  it("groups two wallets over one outputs array into one entry each", () => {
    const result = deriveUnlinkedOutputs({
      outputs: [
        makeUtxo({
          id: "wallet_b:tx_b:0",
          walletId: "wallet_b",
          txid: "tx_b",
          valueSats: 7_000,
        }),
        makeUtxo({
          id: "wallet_a:tx_a:0",
          walletId: WALLET,
          txid: "tx_a",
          valueSats: 5_000,
        }),
        makeUtxo({
          id: "wallet_a:tx_linked:0",
          walletId: WALLET,
          txid: "tx_linked",
          valueSats: 9_000,
          linkedEventId: RECEIPT_ID,
        }),
      ],
      events: [receipt()],
      deletedEventIds: [],
    });

    expect(result).toEqual([
      { walletId: WALLET, count: 1, sats: 5_000 },
      { walletId: "wallet_b", count: 1, sats: 7_000 },
    ]);
  });
});
