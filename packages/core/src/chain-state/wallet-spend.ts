import type { LedgerEvent, SelfTransferOutEvent } from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import type { ChainStateUtxo } from "./row";

export type WalletSpendShape = "self-transfer" | "net" | "floor";

export type WalletSpendFigure = {
  shape: WalletSpendShape;
  sats: number;
  feeSats: number;
  spentSats: number;
  ownSats: number;
};

export type UnderivedSpend = {
  txid: string;
  spentSats: number;
  ownSats: number;
};

export type WalletSpendRowIndex = {
  spentRowsByTxid: ReadonlyMap<string, readonly ChainStateUtxo[]>;
  ownOutputsByTxid: ReadonlyMap<string, readonly ChainStateUtxo[]>;
};

const compareCodeUnits = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sumOf = (rows: readonly ChainStateUtxo[]): number =>
  rows.reduce((total, row) => total + row.valueSats, 0);

const feeOf = (spentRows: readonly ChainStateUtxo[]): number | null =>
  [...spentRows]
    .sort((left, right) => compareCodeUnits(left.id, right.id))
    .find((row) => row.spentFeeSats !== null && row.spentFeeSats !== undefined)
    ?.spentFeeSats ?? null;

export const deriveWalletSpendFigure = (rows: {
  spentRows: readonly ChainStateUtxo[];
  ownOutputs: readonly ChainStateUtxo[];
}): WalletSpendFigure | null => {
  const feeSats = feeOf(rows.spentRows);

  if (feeSats === null) {
    return null;
  }

  const spentSats = sumOf(rows.spentRows);
  const ownSats = sumOf(rows.ownOutputs);

  if (ownSats === spentSats - feeSats) {
    return {
      shape: "self-transfer",
      sats: spentSats,
      feeSats,
      spentSats,
      ownSats,
    };
  }

  const net = spentSats - ownSats;

  if (net < 0) {
    return { shape: "floor", sats: spentSats, feeSats, spentSats, ownSats };
  }

  return { shape: "net", sats: net, feeSats, spentSats, ownSats };
};

export const indexWalletSpendRows = (
  outputs: readonly ChainStateUtxo[],
  walletId: string,
): WalletSpendRowIndex => {
  const spentRowsByTxid = new Map<string, ChainStateUtxo[]>();
  const ownOutputsByTxid = new Map<string, ChainStateUtxo[]>();

  for (const output of outputs) {
    if (output.walletId !== walletId) {
      continue;
    }

    if (typeof output.spentByTxid === "string") {
      const spent = spentRowsByTxid.get(output.spentByTxid) ?? [];
      spent.push(output);
      spentRowsByTxid.set(output.spentByTxid, spent);
    }

    const own = ownOutputsByTxid.get(output.txid) ?? [];
    own.push(output);
    ownOutputsByTxid.set(output.txid, own);
  }

  return { spentRowsByTxid, ownOutputsByTxid };
};

export const deriveUnderivedSpends = (
  outputs: readonly ChainStateUtxo[],
): UnderivedSpend[] => {
  const walletIds = [...new Set(outputs.map((output) => output.walletId))].sort(
    compareCodeUnits,
  );
  const entries = new Map<string, UnderivedSpend>();

  for (const walletId of walletIds) {
    const { spentRowsByTxid, ownOutputsByTxid } = indexWalletSpendRows(
      outputs,
      walletId,
    );

    for (const txid of [...spentRowsByTxid.keys()].sort(compareCodeUnits)) {
      if (entries.has(txid)) {
        continue;
      }

      const figure = deriveWalletSpendFigure({
        spentRows: spentRowsByTxid.get(txid) ?? [],
        ownOutputs: ownOutputsByTxid.get(txid) ?? [],
      });

      if (figure?.shape !== "floor") {
        continue;
      }

      entries.set(txid, {
        txid,
        spentSats: figure.spentSats,
        ownSats: figure.ownSats,
      });
    }
  }

  return [...entries.values()].sort((left, right) =>
    compareCodeUnits(left.txid, right.txid),
  );
};

export const isWalletSpendOutflow = (
  event: LedgerEvent,
  walletId: string,
): event is SelfTransferOutEvent => {
  if (
    event.type !== "selfTransferOut" ||
    event.txid === null ||
    event.sourceId !== walletId
  ) {
    return false;
  }

  const externalId = `${walletId}:${event.txid}`;

  return (
    event.externalId === externalId &&
    event.id ===
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId)
  );
};
