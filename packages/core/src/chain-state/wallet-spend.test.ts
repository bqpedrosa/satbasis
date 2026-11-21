import { describe, expect, it } from "vitest";
import type { SelfTransferOutEvent } from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import { makeUtxo } from "../test/chain-state";
import type { ChainStateUtxo } from "./row";
import {
  deriveUnderivedSpends,
  deriveWalletSpendFigure,
  isWalletSpendOutflow,
} from "./wallet-spend";

const SPEND_TXID = "a1".repeat(32);
const SPEND_HEIGHT = 800_010;
const SPEND_TIME = 1_700_000_060_000;
const FEE_SATS = 1_000;

type UtxoOverrides = Partial<Parameters<typeof makeUtxo>[0]>;

const spentRow = (
  valueSats: number,
  overrides: UtxoOverrides = {},
): ChainStateUtxo =>
  makeUtxo({
    valueSats,
    spentByTxid: SPEND_TXID,
    spentBlockHeight: SPEND_HEIGHT,
    spentBlockTime: SPEND_TIME,
    spentFeeSats: FEE_SATS,
    ...overrides,
  });

const ownOutput = (
  valueSats: number,
  overrides: UtxoOverrides = {},
): ChainStateUtxo =>
  makeUtxo({
    id: `wallet_a:${SPEND_TXID}:1`,
    txid: SPEND_TXID,
    vout: 1,
    valueSats,
    blockHeight: SPEND_HEIGHT,
    blockTime: SPEND_TIME,
    ...overrides,
  });

const producerRow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => {
  const externalId = `wallet_a:${SPEND_TXID}`;

  return {
    id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
    type: "selfTransferOut",
    occurredAt: SPEND_TIME,
    updatedAt: 1_600_000_000_000,
    settlementCurrency: "USD",
    sats: 51_000,
    feeSats: FEE_SATS,
    description: null,
    note: null,
    sourceId: "wallet_a",
    sourceLabel: "Cold wallet",
    counterparty: null,
    externalId,
    txid: SPEND_TXID,
    pairingStatus: "pending",
    pairedEventId: null,
    ...overrides,
  };
};

describe("deriveWalletSpendFigure", () => {
  it("C1 — nets the sats that left the wallet for a spend with change", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000)],
        ownOutputs: [ownOutput(69_000)],
      }),
    ).toEqual({
      shape: "net",
      sats: 51_000,
      feeSats: FEE_SATS,
      spentSats: 120_000,
      ownSats: 69_000,
    });
  });

  it("C1 — nets the destination plus the fee when the change is inside ADR-0027's band", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000)],
        ownOutputs: [ownOutput(64_000)],
      }),
    ).toEqual({
      shape: "net",
      sats: 56_000,
      feeSats: FEE_SATS,
      spentSats: 120_000,
      ownSats: 64_000,
    });
  });

  it("C4 — reads the self-transfer identity and keeps the gross figure", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000)],
        ownOutputs: [ownOutput(119_000)],
      }),
    ).toEqual({
      shape: "self-transfer",
      sats: 120_000,
      feeSats: FEE_SATS,
      spentSats: 120_000,
      ownSats: 119_000,
    });
  });

  it("C4 — reads the identity across however many own outputs the transaction has", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000)],
        ownOutputs: [ownOutput(100_000), ownOutput(19_000, { vout: 2 })],
      }),
    ).toEqual({
      shape: "self-transfer",
      sats: 120_000,
      feeSats: FEE_SATS,
      spentSats: 120_000,
      ownSats: 119_000,
    });
  });

  it("C5 — sums the spent rows for a transaction with no stored own output", () => {
    const figure = deriveWalletSpendFigure({
      spentRows: [spentRow(120_000)],
      ownOutputs: [],
    });

    expect(figure?.sats).toBe(120_000);
    expect(figure?.feeSats).toBe(FEE_SATS);
  });

  it("C6 — floors a below-zero derivation at the spent rows and keeps the fee", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000, { spentFeeSats: 250 })],
        ownOutputs: [ownOutput(130_000)],
      }),
    ).toEqual({
      shape: "floor",
      sats: 120_000,
      feeSats: 250,
      spentSats: 120_000,
      ownSats: 130_000,
    });
  });

  it("C6 — keeps zero as the net figure where the identity does not hold", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [spentRow(120_000)],
        ownOutputs: [ownOutput(120_000)],
      }),
    ).toEqual({
      shape: "net",
      sats: 0,
      feeSats: FEE_SATS,
      spentSats: 120_000,
      ownSats: 120_000,
    });
  });

  it("C17 — returns no figure when no spent row carries the fee", () => {
    expect(
      deriveWalletSpendFigure({
        spentRows: [
          spentRow(120_000, { spentFeeSats: null }),
          spentRow(40_000, {
            id: "wallet_a:tx0:1",
            spentFeeSats: null,
          }),
        ],
        ownOutputs: [ownOutput(69_000)],
      }),
    ).toBeNull();
  });

  it("C17 — reads the transaction's fee from whichever row carries it", () => {
    const figure = deriveWalletSpendFigure({
      spentRows: [
        spentRow(40_000, { spentFeeSats: null }),
        spentRow(80_000, { id: "wallet_a:tx0:1", spentFeeSats: 250 }),
      ],
      ownOutputs: [ownOutput(69_000)],
    });

    expect(figure?.feeSats).toBe(250);
    expect(figure?.sats).toBe(51_000);
  });

  it("C19 — returns the same figure when applied again to the same rows", () => {
    const rows = {
      spentRows: [spentRow(120_000)],
      ownOutputs: [ownOutput(69_000)],
    };

    expect(deriveWalletSpendFigure(rows)).toEqual(
      deriveWalletSpendFigure(rows),
    );
  });
});

describe("isWalletSpendOutflow", () => {
  it("C16 — recognises a row this writer wrote for the wallet", () => {
    expect(isWalletSpendOutflow(producerRow(), "wallet_a")).toBe(true);
  });

  it("C16 — recognises the row whatever its pairing status", () => {
    const paired = producerRow({
      pairingStatus: "paired",
      pairedEventId: "evt_receipt",
    });

    expect(isWalletSpendOutflow(paired, "wallet_a")).toBe(true);
  });

  it("C16 — refuses an imported outflow that carries a transaction id", () => {
    const imported = producerRow({
      id: "evt_imported_withdrawal",
      externalId: "strike-withdrawal-1",
    });

    expect(isWalletSpendOutflow(imported, "wallet_a")).toBe(false);
  });

  it("C16 — refuses another wallet's row", () => {
    const externalId = `wallet_b:${SPEND_TXID}`;

    expect(
      isWalletSpendOutflow(
        producerRow({
          id: makeLedgerEventId(
            LEDGER_EVENT_ID_NAMESPACE.walletSpend,
            externalId,
          ),
          sourceId: "wallet_b",
          externalId,
        }),
        "wallet_a",
      ),
    ).toBe(false);
  });

  it("C16 — refuses a row whose id does not recompute", () => {
    expect(
      isWalletSpendOutflow(
        producerRow({ id: "wallet-spend:wallet_a" }),
        "wallet_a",
      ),
    ).toBe(false);
  });

  it("C16 — refuses a row with no transaction id", () => {
    expect(isWalletSpendOutflow(producerRow({ txid: null }), "wallet_a")).toBe(
      false,
    );
  });

  it("C16 — refuses an event that is not an outflow", () => {
    expect(
      isWalletSpendOutflow(
        { ...producerRow(), type: "selfTransferIn" },
        "wallet_a",
      ),
    ).toBe(false);
  });
});

describe("deriveUnderivedSpends", () => {
  const FLOOR_FEE_SATS = 500;
  const OTHER_TXID = "b2".repeat(32);

  const floorRows = (): ChainStateUtxo[] => [
    spentRow(100_000, { spentFeeSats: FLOOR_FEE_SATS }),
    ownOutput(104_500),
  ];

  const otherSpendRows = (): ChainStateUtxo[] => [
    spentRow(200_000, {
      id: `wallet_a:${OTHER_TXID}:0`,
      txid: "f4".repeat(32),
      spentByTxid: OTHER_TXID,
      spentFeeSats: FLOOR_FEE_SATS,
    }),
    ownOutput(210_500, { id: `wallet_a:${OTHER_TXID}:1`, txid: OTHER_TXID }),
  ];

  it("C3 — names the spending transaction by its txid", () => {
    const entries = deriveUnderivedSpends(floorRows());

    expect(entries.map((entry) => entry.txid)).toEqual([SPEND_TXID]);
    expect(entries[0]?.txid).not.toBe(`wallet_a:${SPEND_TXID}`);
  });

  it("C4, C5 — reports the spent-rows sum and the own-outputs sum", () => {
    expect(deriveUnderivedSpends(floorRows())).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C6 — carries the txid and the two sums and nothing that names a story", () => {
    expect(deriveUnderivedSpends(floorRows())[0]).toEqual({
      txid: SPEND_TXID,
      spentSats: 100_000,
      ownSats: 104_500,
    });
  });

  it("C7 — reports nothing for a self-transfer or a net shape", () => {
    expect(
      deriveUnderivedSpends([spentRow(120_000), ownOutput(119_000)]),
    ).toEqual([]);
    expect(
      deriveUnderivedSpends([spentRow(120_000), ownOutput(69_000)]),
    ).toEqual([]);
  });

  it("C8 — reports nothing when no spent row carries the fee", () => {
    expect(
      deriveUnderivedSpends([
        spentRow(100_000, { spentFeeSats: null }),
        ownOutput(104_500),
      ]),
    ).toEqual([]);
  });

  it("C8 — reports nothing for a spend the rows do not record", () => {
    expect(deriveUnderivedSpends([ownOutput(104_500)])).toEqual([]);
  });

  it("C14 — counts one transaction once across two copies of its rows", () => {
    const entries = deriveUnderivedSpends([
      ...floorRows(),
      spentRow(100_000, {
        id: `wallet_b:${SPEND_TXID}:0`,
        walletId: "wallet_b",
        spentFeeSats: FLOOR_FEE_SATS,
      }),
      ownOutput(95_000, {
        id: `wallet_b:${SPEND_TXID}:1`,
        walletId: "wallet_b",
      }),
    ]);

    expect(entries).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C14 — takes the sums from the lowest wallet id that derives the floor", () => {
    const entries = deriveUnderivedSpends([
      spentRow(100_000, { spentFeeSats: FLOOR_FEE_SATS }),
      ownOutput(95_000),
      spentRow(100_000, {
        id: `wallet_b:${SPEND_TXID}:0`,
        walletId: "wallet_b",
        spentFeeSats: FLOOR_FEE_SATS,
      }),
      ownOutput(130_000, {
        id: `wallet_b:${SPEND_TXID}:1`,
        walletId: "wallet_b",
      }),
    ]);

    expect(entries).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 130_000 },
    ]);
  });

  it("C14 — counts one transaction once when both copies derive the floor", () => {
    const entries = deriveUnderivedSpends([
      ...floorRows(),
      spentRow(100_000, {
        id: `wallet_b:${SPEND_TXID}:0`,
        walletId: "wallet_b",
        spentFeeSats: FLOOR_FEE_SATS,
      }),
      ownOutput(130_000, {
        id: `wallet_b:${SPEND_TXID}:1`,
        walletId: "wallet_b",
      }),
    ]);

    expect(entries).toEqual([
      { txid: SPEND_TXID, spentSats: 100_000, ownSats: 104_500 },
    ]);
  });

  it("C19 — orders the entries by transaction id", () => {
    const entries = deriveUnderivedSpends([
      ...floorRows(),
      ...otherSpendRows(),
    ]);

    expect(entries.map((entry) => entry.txid)).toEqual([
      SPEND_TXID,
      OTHER_TXID,
    ]);
  });

  it("C19 — returns the same entries when applied again to the same rows", () => {
    const rows = [...floorRows(), ...otherSpendRows()];

    expect(deriveUnderivedSpends(rows)).toEqual(deriveUnderivedSpends(rows));
  });
});
