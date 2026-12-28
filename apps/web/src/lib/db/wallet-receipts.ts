import {
  type Currency,
  produceUnpairedOutflowDecisions,
  produceWalletPassDecisions,
  type Source,
  UNUSED_ADDRESS_GAP,
  type WalletDescriptorRecord,
  type WalletEvidence,
  type WalletOutputDecision,
} from "@satbasis/core";
import { applyAutomaticPairing } from "./automatic-pairing";
import { listAddresses, listUtxos } from "./chain-state-repository";
import { db } from "./client";
import { listDeletedEvents, listEvents } from "./ledger-repository";
import { listSources } from "./source-repository";

const WALLET_PAIRING_WINDOW_MS = 86_400_000;
const WALLET_UNPAIRED_WITHHOLD_MULTIPLE = 14;
const walletWithholdWindowMs =
  WALLET_PAIRING_WINDOW_MS * WALLET_UNPAIRED_WITHHOLD_MULTIPLE;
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

const readWalletEvidence = async (
  sources: readonly Source[],
): Promise<WalletEvidence[]> =>
  Promise.all(
    sources
      .filter((source) => source.kind === "wallet")
      .map(async (source) => ({
        walletId: source.id,
        addresses: await listAddresses(source.id),
        outputs: await listUtxos(source.id),
      })),
  );

export const recordWalletReceipts = async ({
  sourceId,
  sourceLabel,
  settlementCurrency,
  now,
  walletSources,
}: WalletReceiptsOptions): Promise<number> => {
  const [outputs, ledgerEvents, deletedEvents] = await Promise.all([
    listUtxos(sourceId),
    listEvents(),
    listDeletedEvents(),
  ]);
  const { receipts, outflows } = produceWalletPassDecisions({
    outputs,
    events: ledgerEvents,
    deletedEventIds: deletedEvents.map((mark) => mark.id),
    wallet: { id: sourceId, label: sourceLabel },
    settlementCurrency,
    windowMs: WALLET_PAIRING_WINDOW_MS,
    toleranceSats: WALLET_PAIRING_TOLERANCE_SATS,
    now,
    walletSources,
  });

  if (receipts.length > 0 || outflows.length > 0) {
    await db.transaction("rw", db.events, db.utxos, async () => {
      for (const decision of receipts) {
        await applyDecision(decision, sourceId);
      }

      for (const outflow of outflows) {
        await db.events.put(outflow);
      }
    });
    await applyAutomaticPairing(now);
  }

  const [events, sources] = await Promise.all([listEvents(), listSources()]);
  const unpaired = produceUnpairedOutflowDecisions({
    events,
    sources,
    wallets: await readWalletEvidence(sources),
    walletSources,
    windowMs: WALLET_PAIRING_WINDOW_MS,
    withholdWindowMs: walletWithholdWindowMs,
    toleranceSats: WALLET_PAIRING_TOLERANCE_SATS,
    gapLimit: UNUSED_ADDRESS_GAP,
    now,
  });

  if (unpaired.length > 0) {
    await db.transaction("rw", db.events, async () => {
      for (const outflow of unpaired) {
        await db.events.put(outflow);
      }
    });
    await applyAutomaticPairing(now);
  }

  return receipts.length;
};
