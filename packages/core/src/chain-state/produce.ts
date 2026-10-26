import type {
  Currency,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import type { WalletDescriptorRecord } from "../sources";
import type { ChainStateUtxo } from "./row";
import {
  deriveWalletSpendFigure,
  isWalletSpendOutflow,
  type WalletSpendFigure,
} from "./wallet-spend";

export type ProduceWalletOutputDecisionsOptions = {
  outputs: readonly ChainStateUtxo[];
  events: readonly LedgerEvent[];
  wallet: Pick<Source, "id" | "label">;
  walletSources: readonly WalletDescriptorRecord[];
  settlementCurrency: Currency;
  windowMs: number;
  toleranceSats: number;
  now: number;
};

export type ProduceWalletSpendOutflowsOptions = {
  outputs: readonly ChainStateUtxo[];
  events: readonly LedgerEvent[];
  wallet: Pick<Source, "id" | "label">;
  walletSources: readonly WalletDescriptorRecord[];
  settlementCurrency: Currency;
  now: number;
};

export type ProduceWalletPassDecisionsOptions =
  ProduceWalletOutputDecisionsOptions;

export type WalletPassDecisions = {
  receipts: WalletOutputDecision[];
  outflows: SelfTransferOutEvent[];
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

type ConfirmedSpend = ChainStateUtxo & {
  spentByTxid: string;
  spentBlockHeight: number;
  spentBlockTime: number;
};

type LedgerEventBaseFields = Omit<
  UnknownBasisAcquisitionEvent,
  "type" | "amountMinor" | "basisProvenance" | "classification"
>;

type WalletSpendCandidacy = {
  walletIdsOverTheDescriptor: ReadonlySet<string>;
  figureOf: (txid: string) => WalletSpendFigure | null;
};

const isConfirmed = (output: ChainStateUtxo): output is ConfirmedOutput =>
  output.blockHeight !== null && output.blockTime !== null;

const isConfirmedSpend = (output: ChainStateUtxo): output is ConfirmedSpend =>
  typeof output.spentByTxid === "string" &&
  output.spentBlockHeight !== null &&
  output.spentBlockHeight !== undefined &&
  output.spentBlockTime !== null &&
  output.spentBlockTime !== undefined;

const compareCodeUnits = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const makeExternalId = (output: ChainStateUtxo): string =>
  `${output.txid}:${output.vout}`;

const makeEventId = (output: ChainStateUtxo): string =>
  makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, makeExternalId(output));

const isOwnOutputOfTheNetShape = (
  event: SelfTransferOutEvent,
  output: ConfirmedOutput,
  candidacy: WalletSpendCandidacy,
): boolean =>
  event.txid !== null &&
  output.txid === event.txid &&
  event.sourceId !== null &&
  candidacy.walletIdsOverTheDescriptor.has(event.sourceId) &&
  candidacy.figureOf(event.txid)?.shape === "net";

const isCandidate = (
  event: LedgerEvent,
  output: ConfirmedOutput,
  options: ProduceWalletOutputDecisionsOptions,
  claimedOutflowIds: ReadonlySet<string>,
  candidacy: WalletSpendCandidacy,
): event is SelfTransferOutEvent =>
  event.type === "selfTransferOut" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null &&
  !claimedOutflowIds.has(event.id) &&
  (event.txid === null || output.spentByTxid !== event.txid) &&
  !isOwnOutputOfTheNetShape(event, output, candidacy) &&
  Math.abs(event.occurredAt - output.blockTime) <= options.windowMs &&
  Math.abs(event.sats - (event.feeSats ?? 0) - output.valueSats) <=
    options.toleranceSats;

export const isReDecidableReceipt = (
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

export const redecideReceiptForGroup = (
  receipt: UnknownBasisAcquisitionEvent,
  now: number,
): SelfTransferInEvent | null =>
  isReDecidableReceipt(receipt)
    ? {
        ...makeCarriedBase(receipt, now),
        type: "selfTransferIn",
        pairingStatus: "paired",
        pairedEventId: null,
      }
    : null;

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
  left.blockTime - right.blockTime || compareCodeUnits(left.id, right.id);

const decideOutput = (
  output: ConfirmedOutput,
  options: ProduceWalletOutputDecisionsOptions,
  candidates: readonly SelfTransferOutEvent[],
  createdByWalletSpend: boolean,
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
      return createdByWalletSpend
        ? undefined
        : {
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

  if (!isReDecidableReceipt(stored) || outflow === undefined) {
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
  const walletSpendTxids = new Set(
    options.outputs.flatMap((output) =>
      typeof output.spentByTxid === "string" ? [output.spentByTxid] : [],
    ),
  );
  const outputs = options.outputs.filter(isConfirmed).sort(byBlockTimeThenId);
  const spentRowsByTxid = new Map<string, ChainStateUtxo[]>();
  const ownOutputsByTxid = new Map<string, ChainStateUtxo[]>();

  for (const output of options.outputs) {
    if (output.walletId !== options.wallet.id) {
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

  const figures = new Map<string, WalletSpendFigure | null>();
  const candidacy: WalletSpendCandidacy = {
    walletIdsOverTheDescriptor: descriptorGroupIdsOf(
      options.wallet.id,
      options.walletSources,
    ),
    figureOf: (txid) => {
      const memo = figures.get(txid);

      if (memo !== undefined) {
        return memo;
      }

      const figure = deriveWalletSpendFigure({
        spentRows: spentRowsByTxid.get(txid) ?? [],
        ownOutputs: ownOutputsByTxid.get(txid) ?? [],
      });

      figures.set(txid, figure);

      return figure;
    },
  };

  for (const output of outputs) {
    const eventId = makeEventId(output);

    if (decidedEventIds.has(eventId)) {
      continue;
    }

    const candidates = options.events.filter((event) =>
      isCandidate(event, output, options, claimedOutflowIds, candidacy),
    );

    if (candidates.length > 1) {
      continue;
    }

    const decision = decideOutput(
      output,
      options,
      candidates,
      walletSpendTxids.has(output.txid),
    );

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

const compareSources = (
  left: WalletDescriptorRecord,
  right: WalletDescriptorRecord,
): number =>
  left.createdAt - right.createdAt ||
  compareCodeUnits(left.sourceId, right.sourceId);

const descriptorGroupOf = (
  walletId: string,
  walletSources: readonly WalletDescriptorRecord[],
): readonly WalletDescriptorRecord[] => {
  const current = walletSources.find((source) => source.sourceId === walletId);

  return current === undefined
    ? []
    : walletSources.filter(
        (source) => source.descriptor === current.descriptor,
      );
};

const descriptorGroupIdsOf = (
  walletId: string,
  walletSources: readonly WalletDescriptorRecord[],
): ReadonlySet<string> => {
  const members = descriptorGroupOf(walletId, walletSources).map(
    (source) => source.sourceId,
  );

  return new Set(members.length === 0 ? [walletId] : members);
};

const electedSourceOf = (
  walletId: string,
  walletSources: readonly WalletDescriptorRecord[],
): WalletDescriptorRecord | undefined =>
  [...descriptorGroupOf(walletId, walletSources)].sort(compareSources)[0];

const isRemovedWriterEvent = (
  event: LedgerEvent,
  spendTxid: string,
  liveSourceIds: ReadonlySet<string>,
): boolean =>
  event.type === "selfTransferOut" &&
  event.txid === spendTxid &&
  event.sourceId !== null &&
  !liveSourceIds.has(event.sourceId) &&
  isWalletSpendOutflow(event, event.sourceId);

const spendOutflowOf = (
  rows: readonly ConfirmedSpend[],
  ownOutputs: readonly ChainStateUtxo[],
  wallet: Pick<Source, "id" | "label">,
  settlementCurrency: Currency,
  now: number,
): SelfTransferOutEvent | undefined => {
  const figure = deriveWalletSpendFigure({ spentRows: rows, ownOutputs });

  if (figure === null) {
    return undefined;
  }

  const sorted = [...rows].sort((left, right) =>
    compareCodeUnits(left.id, right.id),
  );
  const [first] = [...sorted].sort(
    (left, right) =>
      left.spentBlockHeight - right.spentBlockHeight ||
      compareCodeUnits(left.id, right.id),
  );

  if (first === undefined) {
    return undefined;
  }

  const txid = first.spentByTxid;
  const externalId = `${wallet.id}:${txid}`;

  return {
    id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
    type: "selfTransferOut",
    occurredAt: first.spentBlockTime,
    updatedAt: now,
    settlementCurrency,
    sats: figure.sats,
    feeSats: figure.feeSats,
    description: null,
    note: null,
    sourceId: wallet.id,
    sourceLabel: wallet.label,
    counterparty: null,
    externalId,
    txid,
    pairingStatus: "pending",
    pairedEventId: null,
  };
};

export const produceWalletSpendOutflows = (
  options: ProduceWalletSpendOutflowsOptions,
): SelfTransferOutEvent[] => {
  const elected = electedSourceOf(options.wallet.id, options.walletSources);

  if (elected !== undefined && elected.sourceId !== options.wallet.id) {
    return [];
  }

  const liveSourceIds = new Set(
    options.walletSources.map((source) => source.sourceId),
  );
  const spentByTxid = new Map<string, ConfirmedSpend[]>();

  for (const output of options.outputs) {
    if (!isConfirmedSpend(output)) {
      continue;
    }

    const rows = spentByTxid.get(output.spentByTxid) ?? [];
    rows.push(output);
    spentByTxid.set(output.spentByTxid, rows);
  }

  const outflows: SelfTransferOutEvent[] = [];

  for (const [txid, rows] of [...spentByTxid.entries()].sort((left, right) =>
    compareCodeUnits(left[0], right[0]),
  )) {
    const eventId = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.walletSpend,
      `${options.wallet.id}:${txid}`,
    );

    if (options.events.some((event) => event.id === eventId)) {
      continue;
    }

    if (
      options.events.some((event) =>
        isRemovedWriterEvent(event, txid, liveSourceIds),
      )
    ) {
      continue;
    }

    const outflow = spendOutflowOf(
      rows,
      options.outputs.filter(
        (output) =>
          output.walletId === options.wallet.id && output.txid === txid,
      ),
      options.wallet,
      options.settlementCurrency,
      options.now,
    );

    if (outflow !== undefined) {
      outflows.push(outflow);
    }
  }

  return outflows;
};

export const produceWalletPassDecisions = (
  options: ProduceWalletPassDecisionsOptions,
): WalletPassDecisions => {
  const created = produceWalletSpendOutflows(options);
  const receipts = produceWalletOutputDecisions({
    ...options,
    events: [...options.events, ...created],
  });
  const outflows = new Map<string, SelfTransferOutEvent>();

  for (const decision of receipts) {
    if (decision.outflow !== null) {
      outflows.set(decision.outflow.id, decision.outflow);
    }
  }

  for (const outflow of created) {
    if (!outflows.has(outflow.id)) {
      outflows.set(outflow.id, outflow);
    }
  }

  return { receipts, outflows: [...outflows.values()] };
};
