import {
  type ChainStateUtxo,
  LEDGER_EVENT_ID_NAMESPACE,
  type LedgerEvent,
  makeLedgerEventId,
  type SelfTransferOutEvent,
  type UnknownBasisAcquisitionEvent,
} from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { makeUtxo } from "../../test/wallet-fixtures";
import { spendFigureUpdates } from "./spend-figure-upgrade";

const WALLET = "src_spend_cold";
const OTHER_WALLET = "src_spend_paper";
const TXID = "aa".repeat(32);
const SPEND_TXID = "cc".repeat(32);
const BLOCK_TIME = 1_700_000_060_000;
const OLD_NOW = 1_600_000_000_000;

type RowOverrides = Partial<ChainStateUtxo>;

const spendIdOf = (walletId: string, txid: string): string =>
  makeLedgerEventId(
    LEDGER_EVENT_ID_NAMESPACE.walletSpend,
    `${walletId}:${txid}`,
  );

const walletSpend = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => {
  const externalId = `${WALLET}:${SPEND_TXID}`;

  return {
    id: spendIdOf(WALLET, SPEND_TXID),
    type: "selfTransferOut",
    occurredAt: BLOCK_TIME,
    updatedAt: OLD_NOW,
    settlementCurrency: "USD",
    sats: 120_000,
    feeSats: 1_000,
    description: null,
    note: null,
    sourceId: WALLET,
    sourceLabel: "Cold wallet",
    counterparty: null,
    externalId,
    txid: SPEND_TXID,
    pairingStatus: "pending",
    pairedEventId: null,
    ...overrides,
  };
};

const spentRow = (overrides: RowOverrides = {}) =>
  makeUtxo(WALLET, TXID, 0, {
    valueSats: 120_000,
    spentByTxid: SPEND_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: BLOCK_TIME,
    spentFeeSats: 1_000,
    ...overrides,
  });

const changeRow = (overrides: RowOverrides = {}) =>
  makeUtxo(WALLET, SPEND_TXID, 1, {
    valueSats: 69_000,
    blockHeight: 800_010,
    blockTime: BLOCK_TIME,
    ...overrides,
  });

const rowsFor = (txid: string): ChainStateUtxo[] => [
  makeUtxo(WALLET, `in-${txid}`, 0, {
    valueSats: 120_000,
    spentByTxid: txid,
    spentBlockHeight: 800_010,
    spentBlockTime: BLOCK_TIME,
    spentFeeSats: 1_000,
  }),
  makeUtxo(WALLET, txid, 1, {
    valueSats: 69_000,
    blockHeight: 800_010,
    blockTime: BLOCK_TIME,
  }),
];

const destinationReceipt = (): UnknownBasisAcquisitionEvent => ({
  id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, `${SPEND_TXID}:0`),
  type: "unknownBasisAcquisition",
  occurredAt: BLOCK_TIME,
  updatedAt: OLD_NOW,
  settlementCurrency: "USD",
  sats: 50_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: OTHER_WALLET,
  sourceLabel: "Paper wallet",
  counterparty: null,
  externalId: `${SPEND_TXID}:0`,
  txid: SPEND_TXID,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

describe("spendFigureUpdates", () => {
  it("C11 — rewrites a pending outflow to the sats that left the wallet", () => {
    expect(
      spendFigureUpdates([walletSpend()], [spentRow(), changeRow()]),
    ).toEqual([{ id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 }]);
  });

  it("C12 — rewrites an unpaired outflow and leaves its status and link as stored", () => {
    const unpaired = walletSpend({
      pairingStatus: "unpaired",
      pairedEventId: null,
    });

    expect(spendFigureUpdates([unpaired], [spentRow(), changeRow()])).toEqual([
      { id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 },
    ]);
    expect(unpaired.pairingStatus).toBe("unpaired");
    expect(unpaired.pairedEventId).toBeNull();
  });

  it("C1 — rewrites a pass-written pair to the sats that left the wallet", () => {
    const receiptId = destinationReceipt().id;
    const paired = walletSpend({
      pairingStatus: "paired",
      pairedEventId: receiptId,
    });

    expect(spendFigureUpdates([paired], [spentRow(), changeRow()])).toEqual([
      { id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 },
    ]);
    expect(paired.pairingStatus).toBe("paired");
    expect(paired.pairedEventId).toBe(receiptId);
    expect(paired.updatedAt).toBe(OLD_NOW);
  });

  it("C1 — rewrites a pairing a person asserted to the sats that left the wallet", () => {
    const paired = walletSpend({
      pairingStatus: "paired",
      pairedEventId: "evt_person_asserted",
    });

    expect(spendFigureUpdates([paired], [spentRow(), changeRow()])).toEqual([
      { id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 },
    ]);
    expect(paired.pairedEventId).toBe("evt_person_asserted");
  });

  it("C1 — rewrites a group member and a broken pair to the sats that left the wallet", () => {
    const brokenTxid = "dd".repeat(32);
    const member = walletSpend({
      pairingStatus: "paired",
      pairedEventId: null,
    });
    const brokenPair = walletSpend({
      id: spendIdOf(WALLET, brokenTxid),
      externalId: `${WALLET}:${brokenTxid}`,
      txid: brokenTxid,
      pairingStatus: "paired",
      pairedEventId: null,
    });

    expect(
      spendFigureUpdates(
        [member, brokenPair],
        [...rowsFor(SPEND_TXID), ...rowsFor(brokenTxid)],
      ),
    ).toEqual([
      { id: member.id, sats: 51_000 },
      { id: brokenPair.id, sats: 51_000 },
    ]);
  });

  it("C1 — rewrites all three stored pairing states", () => {
    const unpairedTxid = "dd".repeat(32);
    const pairedTxid = "ee".repeat(32);
    const pending = walletSpend();
    const unpaired = walletSpend({
      id: spendIdOf(WALLET, unpairedTxid),
      externalId: `${WALLET}:${unpairedTxid}`,
      txid: unpairedTxid,
      pairingStatus: "unpaired",
    });
    const paired = walletSpend({
      id: spendIdOf(WALLET, pairedTxid),
      externalId: `${WALLET}:${pairedTxid}`,
      txid: pairedTxid,
      pairingStatus: "paired",
      pairedEventId: null,
    });

    expect(
      spendFigureUpdates(
        [pending, unpaired, paired],
        [
          ...rowsFor(SPEND_TXID),
          ...rowsFor(unpairedTxid),
          ...rowsFor(pairedTxid),
        ],
      ),
    ).toEqual([
      { id: pending.id, sats: 51_000 },
      { id: unpaired.id, sats: 51_000 },
      { id: paired.id, sats: 51_000 },
    ]);
  });

  it("C1 — rewrites a stored group's two members to the derived figure", () => {
    const first = walletSpend({
      id: spendIdOf(WALLET, TXID),
      externalId: `${WALLET}:${TXID}`,
      txid: TXID,
      pairingStatus: "paired",
      pairedEventId: null,
    });
    const second = walletSpend({
      pairingStatus: "paired",
      pairedEventId: null,
    });

    expect(
      spendFigureUpdates(
        [first, second],
        [...rowsFor(TXID), ...rowsFor(SPEND_TXID)],
      ),
    ).toEqual([
      { id: first.id, sats: 51_000 },
      { id: second.id, sats: 51_000 },
    ]);
  });

  it("C15 — proposes sats and nothing else, and mutates no event", () => {
    const events: LedgerEvent[] = [walletSpend(), destinationReceipt()];
    const snapshot = events.map((event) => ({ ...event }));

    expect(spendFigureUpdates(events, [spentRow(), changeRow()])).toEqual([
      { id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 },
    ]);
    expect(events).toEqual(snapshot);
  });

  it("C16 — leaves an imported outflow that carries a transaction id alone", () => {
    const imported = walletSpend({
      id: "evt_imported_withdrawal",
      externalId: "strike-withdrawal-1",
    });

    expect(spendFigureUpdates([imported], [spentRow(), changeRow()])).toEqual(
      [],
    );
  });

  it("C16 — leaves another wallet's outflow alone", () => {
    const other = walletSpend({
      id: spendIdOf(OTHER_WALLET, SPEND_TXID),
      externalId: `${OTHER_WALLET}:${SPEND_TXID}`,
      sourceId: OTHER_WALLET,
      sourceLabel: "Paper wallet",
    });

    expect(spendFigureUpdates([other], [spentRow(), changeRow()])).toEqual([]);
  });

  it("C16 — leaves a row whose id does not recompute alone", () => {
    expect(
      spendFigureUpdates(
        [walletSpend({ id: "wallet-spend:src_spend_cold:tx" })],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C16 — leaves an event that is not an outflow alone, even when it carries a spend-shaped identity", () => {
    const inbound = { ...walletSpend(), type: "selfTransferIn" as const };

    expect(spendFigureUpdates([inbound], [spentRow(), changeRow()])).toEqual(
      [],
    );
  });

  it("C16 — leaves an outflow with no transaction id alone", () => {
    expect(
      spendFigureUpdates(
        [walletSpend({ txid: null })],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C16 — leaves an outflow with no source id alone", () => {
    expect(
      spendFigureUpdates(
        [walletSpend({ sourceId: null })],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C16 — leaves an outflow whose external id is not the wallet's and the transaction's alone", () => {
    expect(
      spendFigureUpdates(
        [walletSpend({ externalId: "strike-withdrawal-1" })],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C17 — leaves a row alone when the transaction's rows are absent", () => {
    expect(spendFigureUpdates([walletSpend()], [])).toEqual([]);
  });

  it("C17 — leaves a row alone when none of its rows carries the fee", () => {
    expect(
      spendFigureUpdates(
        [walletSpend()],
        [spentRow({ spentFeeSats: null }), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C17 — reads the fee from whichever row of the transaction carries it", () => {
    const first = spentRow({ valueSats: 100_000, spentFeeSats: null });
    const second = makeUtxo(WALLET, TXID, 1, {
      valueSats: 20_000,
      spentByTxid: SPEND_TXID,
      spentBlockHeight: 800_010,
      spentBlockTime: BLOCK_TIME,
      spentFeeSats: 1_000,
    });

    expect(
      spendFigureUpdates([walletSpend()], [first, second, changeRow()]),
    ).toEqual([{ id: spendIdOf(WALLET, SPEND_TXID), sats: 51_000 }]);
  });

  it("C18 — writes no pairing and rewrites no other event", () => {
    const events: LedgerEvent[] = [walletSpend(), destinationReceipt()];
    const updates = spendFigureUpdates(events, [spentRow(), changeRow()]);

    expect(updates.map((update) => update.id)).toEqual([
      spendIdOf(WALLET, SPEND_TXID),
    ]);
    expect(updates.map((update) => Object.keys(update))).toEqual([
      ["id", "sats"],
    ]);
  });

  it("C19 — proposes nothing when applied again to the rewritten row", () => {
    const [update] = spendFigureUpdates(
      [walletSpend()],
      [spentRow(), changeRow()],
    );

    if (update === undefined) {
      throw new Error("expected the upgrade to rewrite the outflow");
    }

    expect(
      spendFigureUpdates(
        [walletSpend({ sats: update.sats })],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });

  it("C6 — proposes nothing when applied again to a rewritten paired row", () => {
    const receiptId = destinationReceipt().id;
    const [update] = spendFigureUpdates(
      [
        walletSpend({
          pairingStatus: "paired",
          pairedEventId: receiptId,
        }),
      ],
      [spentRow(), changeRow()],
    );

    if (update === undefined) {
      throw new Error("expected the upgrade to rewrite the paired outflow");
    }

    expect(
      spendFigureUpdates(
        [
          walletSpend({
            sats: update.sats,
            pairingStatus: "paired",
            pairedEventId: receiptId,
          }),
        ],
        [spentRow(), changeRow()],
      ),
    ).toEqual([]);
  });
});
