import type { ChainStateUtxo, LedgerEvent } from "@zk-sats/core";
import { deriveWalletSpendFigure, isWalletSpendOutflow } from "@zk-sats/core";

export type SpendFigureUpdate = { id: string; sats: number };

export const spendFigureUpdates = (
  events: readonly LedgerEvent[],
  utxos: readonly ChainStateUtxo[],
): SpendFigureUpdate[] => {
  const updates: SpendFigureUpdate[] = [];

  for (const event of events) {
    if (
      event.type !== "selfTransferOut" ||
      event.txid === null ||
      event.sourceId === null ||
      event.pairingStatus === "paired" ||
      !isWalletSpendOutflow(event, event.sourceId)
    ) {
      continue;
    }

    const txid = event.txid;
    const walletRows = utxos.filter((row) => row.walletId === event.sourceId);
    const figure = deriveWalletSpendFigure({
      spentRows: walletRows.filter((row) => row.spentByTxid === txid),
      ownOutputs: walletRows.filter((row) => row.txid === txid),
    });

    if (figure === null || figure.sats === event.sats) {
      continue;
    }

    updates.push({ id: event.id, sats: figure.sats });
  }

  return updates;
};
