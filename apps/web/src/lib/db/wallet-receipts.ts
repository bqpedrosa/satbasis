import {
  type Currency,
  produceWalletPassDecisions,
  type WalletDescriptorRecord,
  type WalletOutputDecision,
} from "@zk-sats/core";
import { listUtxos } from "./chain-state-repository";
import { db } from "./client";
import { listEvents } from "./ledger-repository";

const WALLET_PAIRING_WINDOW_MS = 86_400_000;
const WALLET_PAIRING_TOLERANCE_SATS = 10_000;

export type WalletReceiptsOptions = {
  sourceId: string;
  sourceLabel: string;
  settlementCurrency: Currency;
  now: number;
  walletSources: readonly WalletDescriptorRecord[];
};

const applyDecision = async (
  decision: WalletOutputDecision,
  sourceId: string,
): Promise<void> => {
  const row = await db.utxos.get(decision.output.id);

  if (row?.walletId !== sourceId) {
    return;
  }

  await db.events.put(decision.receipt);

  if (decision.outflow !== null) {
    await db.events.put(decision.outflow);
  }

  await db.utxos.update(decision.output.id, {
    linkedEventId: decision.receipt.id,
  });
};

export const recordWalletReceipts = async ({
  sourceId,
  sourceLabel,
  settlementCurrency,
  now,
  walletSources,
}: WalletReceiptsOptions): Promise<number> => {
  const { receipts, outflows } = produceWalletPassDecisions({
    outputs: await listUtxos(sourceId),
    events: await listEvents(),
    wallet: { id: sourceId, label: sourceLabel },
    settlementCurrency,
    windowMs: WALLET_PAIRING_WINDOW_MS,
    toleranceSats: WALLET_PAIRING_TOLERANCE_SATS,
    now,
    walletSources,
  });

  if (receipts.length === 0 && outflows.length === 0) {
    return 0;
  }

  await db.transaction("rw", db.events, db.utxos, async () => {
    for (const decision of receipts) {
      await applyDecision(decision, sourceId);
    }

    for (const outflow of outflows) {
      await db.events.put(outflow);
    }
  });

  return receipts.length;
};
