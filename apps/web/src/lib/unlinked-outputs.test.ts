import { describe, expect, it } from "vitest";
import {
  makeSource,
  makeUnknownBasisAcquisitionEvent,
} from "../test/backup-fixtures";
import { makeUtxo } from "../test/wallet-fixtures";
import { deriveWalletUnlinkedOutputs } from "./unlinked-outputs";

const WALLET = "wallet_a";
const LABEL = "Cold wallet";
const SOURCE = makeSource({ id: WALLET, label: LABEL });

const receipt = (id: string) =>
  makeUnknownBasisAcquisitionEvent({
    id,
    sats: 50_000,
    sourceId: WALLET,
    sourceLabel: LABEL,
    externalId: "tx1:0",
    txid: "tx1",
  });

describe("deriveWalletUnlinkedOutputs", () => {
  it("reports one entry per active wallet source, keyed by its current label", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [
        makeSource({ id: WALLET, label: "Renamed wallet" }),
        makeSource({ id: "wallet_b", label: "Second wallet" }),
      ],
      events: [],
      chainState: [
        makeUtxo(WALLET, "tx_a", 0, { valueSats: 10_000 }),
        makeUtxo("wallet_b", "tx_b", 0, { valueSats: 20_000 }),
        makeUtxo("wallet_b", "tx_c", 0, { valueSats: 30_000 }),
      ],
      deletedEventIds: [],
    });

    expect(result).toEqual([
      { sourceId: "wallet_a", label: "Renamed wallet", count: 1, sats: 10_000 },
      { sourceId: "wallet_b", label: "Second wallet", count: 2, sats: 50_000 },
    ]);
    expect(new Set(result.map((entry) => entry.sourceId)).size).toBe(
      result.length,
    );
  });

  it("reports neither a wallet source that has not finished a scan nor one whose walk failed", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [
        makeSource({ id: WALLET, status: "syncing" }),
        makeSource({ id: "wallet_b", status: "error" }),
      ],
      events: [],
      chainState: [
        makeUtxo(WALLET, "tx_a", 0),
        makeUtxo("wallet_b", "tx_b", 0),
      ],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("reports nothing for an active wallet that has stored no row to compare", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [SOURCE],
      events: [],
      chainState: [],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("reports nothing for an active wallet whose stored rows are all decided", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [SOURCE],
      events: [receipt("evt_one")],
      chainState: [makeUtxo(WALLET, "tx1", 0, { linkedEventId: "evt_one" })],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("reports the outputs a walk that stopped at the address limit stored", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [SOURCE],
      events: [],
      chainState: [makeUtxo(WALLET, "tx1", 0, { valueSats: 12_000 })],
      deletedEventIds: [],
    });

    expect(result).toEqual([
      { sourceId: "wallet_a", label: "Cold wallet", count: 1, sats: 12_000 },
    ]);
  });

  it("reports nothing for a source that is not a wallet", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [
        makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
      ],
      events: [],
      chainState: [makeUtxo("src_strike", "tx1", 0)],
      deletedEventIds: [],
    });

    expect(result).toEqual([]);
  });

  it("keeps a tombstoned link decided and reports a link that resolves to nothing", () => {
    const result = deriveWalletUnlinkedOutputs({
      sources: [SOURCE],
      events: [receipt("evt_kept")],
      chainState: [
        makeUtxo(WALLET, "tx_deleted", 0, { linkedEventId: "evt_deleted" }),
        makeUtxo(WALLET, "tx_dangling", 0, {
          valueSats: 7_500,
          linkedEventId: "evt_gone",
        }),
        makeUtxo(WALLET, "tx_kept", 0, { linkedEventId: "evt_kept" }),
      ],
      deletedEventIds: ["evt_deleted"],
    });

    expect(result).toEqual([
      { sourceId: "wallet_a", label: "Cold wallet", count: 1, sats: 7_500 },
    ]);
  });
});
