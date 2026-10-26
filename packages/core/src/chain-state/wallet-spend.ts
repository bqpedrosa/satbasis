import type { LedgerEvent, SelfTransferOutEvent } from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import type { ChainStateUtxo } from "./row";

export type WalletSpendShape = "self-transfer" | "net" | "floor";

export type WalletSpendFigure = {
  shape: WalletSpendShape;
  sats: number;
  feeSats: number;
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
    return { shape: "self-transfer", sats: spentSats, feeSats };
  }

  const net = spentSats - ownSats;

  if (net < 0) {
    return { shape: "floor", sats: spentSats, feeSats };
  }

  return { shape: "net", sats: net, feeSats };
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
