import type {
  Currency,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import type { ChainStateUtxo } from "./row";

export type ProduceWalletOutputDecisionsOptions = {
  outputs: readonly ChainStateUtxo[];
  events: readonly LedgerEvent[];
  wallet: Pick<Source, "id" | "label">;
  settlementCurrency: Currency;
  windowMs: number;
  toleranceSats: number;
  now: number;
};

export type WalletOutputDecisionAction = "create" | "replace";

export type WalletOutputDecision = {
  output: ChainStateUtxo;
  receipt: UnknownBasisAcquisitionEvent | SelfTransferInEvent;
  outflow: SelfTransferOutEvent | null;
  action: WalletOutputDecisionAction;
};

type ConfirmedOutput = ChainStateUtxo & {
  blockHeight: number;
  blockTime: number;
};

type LedgerEventBaseFields = Omit<
  UnknownBasisAcquisitionEvent,
  "type" | "amountMinor" | "basisProvenance" | "classification"
>;

const isConfirmed = (output: ChainStateUtxo): output is ConfirmedOutput =>
  output.blockHeight !== null && output.blockTime !== null;

const makeExternalId = (output: ChainStateUtxo): string =>
  `${output.txid}:${output.vout}`;

const makeEventId = (output: ChainStateUtxo): string =>
  makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, makeExternalId(output));

const isCandidate = (
  event: LedgerEvent,
  output: ConfirmedOutput,
  options: ProduceWalletOutputDecisionsOptions,
  claimedOutflowIds: ReadonlySet<string>,
): event is SelfTransferOutEvent =>
  event.type === "selfTransferOut" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null &&
  !claimedOutflowIds.has(event.id) &&
  Math.abs(event.occurredAt - output.blockTime) <= options.windowMs &&
  Math.abs(event.sats - (event.feeSats ?? 0) - output.valueSats) <=
    options.toleranceSats;

const isReDecidable = (
  event: LedgerEvent,
): event is UnknownBasisAcquisitionEvent =>
  event.type === "unknownBasisAcquisition" &&
  event.amountMinor === null &&
  event.basisProvenance === "unknown" &&
  event.classification === null;

const makeObservedBase = (
  output: ConfirmedOutput,
  wallet: Pick<Source, "id" | "label">,
  settlementCurrency: Currency,
  now: number,
): LedgerEventBaseFields => ({
  id: makeEventId(output),
  occurredAt: output.blockTime,
  updatedAt: now,
  settlementCurrency,
  sats: output.valueSats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: wallet.id,
  sourceLabel: wallet.label,
  counterparty: null,
  externalId: makeExternalId(output),
  txid: output.txid,
});

const makeCarriedBase = (
  stored: UnknownBasisAcquisitionEvent,
  now: number,
): LedgerEventBaseFields => ({
  id: stored.id,
  occurredAt: stored.occurredAt,
  updatedAt: now,
  settlementCurrency: stored.settlementCurrency,
  sats: stored.sats,
  feeSats: stored.feeSats,
  description: stored.description,
  note: stored.note,
  sourceId: stored.sourceId,
  sourceLabel: stored.sourceLabel,
  counterparty: stored.counterparty,
  externalId: stored.externalId,
  txid: stored.txid,
});

const makeReceipt = (
  base: LedgerEventBaseFields,
): UnknownBasisAcquisitionEvent => ({
  ...base,
  type: "unknownBasisAcquisition",
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

const makePairedTransferIn = (
  base: LedgerEventBaseFields,
  outflow: SelfTransferOutEvent,
): SelfTransferInEvent => ({
  ...base,
  type: "selfTransferIn",
  pairingStatus: "paired",
  pairedEventId: outflow.id,
});

const makePairedTransferOut = (
  outflow: SelfTransferOutEvent,
  receiptId: string,
  now: number,
): SelfTransferOutEvent => ({
  ...outflow,
  pairingStatus: "paired",
  pairedEventId: receiptId,
  updatedAt: now,
});

const byBlockTimeThenId = (
  left: ConfirmedOutput,
  right: ConfirmedOutput,
): number =>
  left.blockTime - right.blockTime ||
  (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

const decideOutput = (
  output: ConfirmedOutput,
  options: ProduceWalletOutputDecisionsOptions,
  candidates: readonly SelfTransferOutEvent[],
): WalletOutputDecision | undefined => {
  const [outflow] = candidates;
  const stored = options.events.find(
    (event) => event.id === makeEventId(output),
  );

  if (stored === undefined) {
    const observedBase = makeObservedBase(
      output,
      options.wallet,
      options.settlementCurrency,
      options.now,
    );

    if (outflow === undefined) {
      return {
        output: { ...output },
        receipt: makeReceipt(observedBase),
        outflow: null,
        action: "create",
      };
    }

    const receipt = makePairedTransferIn(observedBase, outflow);

    return {
      output: { ...output },
      receipt,
      outflow: makePairedTransferOut(outflow, receipt.id, options.now),
      action: "create",
    };
  }

  if (!isReDecidable(stored) || outflow === undefined) {
    return undefined;
  }

  const receipt = makePairedTransferIn(
    makeCarriedBase(stored, options.now),
    outflow,
  );

  return {
    output: { ...output },
    receipt,
    outflow: makePairedTransferOut(outflow, receipt.id, options.now),
    action: "replace",
  };
};

export const produceWalletOutputDecisions = (
  options: ProduceWalletOutputDecisionsOptions,
): WalletOutputDecision[] => {
  const decisions: WalletOutputDecision[] = [];
  const claimedOutflowIds = new Set<string>();
  const decidedEventIds = new Set<string>();
  const outputs = options.outputs.filter(isConfirmed).sort(byBlockTimeThenId);

  for (const output of outputs) {
    const eventId = makeEventId(output);

    if (decidedEventIds.has(eventId)) {
      continue;
    }

    const candidates = options.events.filter((event) =>
      isCandidate(event, output, options, claimedOutflowIds),
    );

    if (candidates.length > 1) {
      continue;
    }

    const decision = decideOutput(output, options, candidates);

    if (decision === undefined) {
      continue;
    }

    decisions.push(decision);
    decidedEventIds.add(eventId);

    if (decision.outflow !== null) {
      claimedOutflowIds.add(decision.outflow.id);
    }
  }

  return decisions;
};
