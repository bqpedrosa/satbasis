import type {
  Address,
  Currency,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  SourceKind,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import {
  feeReadingOutflowIds,
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  movedSatsOf,
} from "../ledger";
import type { WalletDescriptorRecord } from "../sources";
import type { ChainStateUtxo } from "./row";
import {
  deriveUnderivedSpends,
  deriveWalletSpendFigure,
  indexWalletSpendRows,
  isWalletSpendOutflow,
  type UnderivedSpend,
  type WalletSpendFigure,
} from "./wallet-spend";

export type ProduceWalletOutputDecisionsOptions = {
  outputs: readonly ChainStateUtxo[];
  events: readonly LedgerEvent[];
  deletedEventIds: readonly string[];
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
  deletedEventIds: readonly string[];
  wallet: Pick<Source, "id" | "label">;
  walletSources: readonly WalletDescriptorRecord[];
  settlementCurrency: Currency;
  now: number;
};

export type ProduceWalletPassDecisionsOptions =
  ProduceWalletOutputDecisionsOptions;

export type WalletEvidence = {
  walletId: string;
  addresses: readonly Address[];
  outputs: readonly ChainStateUtxo[];
};

export type ProduceUnpairedOutflowDecisionsOptions = {
  events: readonly LedgerEvent[];
  sources: readonly Source[];
  wallets: readonly WalletEvidence[];
  walletSources: readonly WalletDescriptorRecord[];
  windowMs: number;
  withholdWindowMs: number;
  toleranceSats: number;
  gapLimit: number;
  now: number;
};

export type WalletPassDecisions = {
  receipts: WalletOutputDecision[];
  outflows: SelfTransferOutEvent[];
  underivedSpends: UnderivedSpend[];
};

export type WalletOutputDecisionAction = "create" | "replace";

export type WalletOutputDecision = {
  output: ChainStateUtxo;
  receipt: UnknownBasisAcquisitionEvent | SelfTransferInEvent;
  outflow: SelfTransferOutEvent | null;
  action: WalletOutputDecisionAction;
};

export type ConfirmedOutput = ChainStateUtxo & {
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

export const isConfirmed = (
  output: ChainStateUtxo,
): output is ConfirmedOutput =>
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

const matchesByTxidOrBand = (
  outflow: SelfTransferOutEvent,
  output: Pick<ConfirmedOutput, "txid" | "blockTime" | "valueSats">,
  windowMs: number,
  toleranceSats: number,
  feeReadingIds: ReadonlySet<string>,
): boolean =>
  outflow.txid !== null
    ? outflow.txid === output.txid
    : isInsideWindow(output.blockTime, outflow, windowMs) &&
      isInsideTolerance(
        outflow,
        output.valueSats,
        toleranceSats,
        feeReadingIds,
      );

const isCandidate = (
  event: LedgerEvent,
  output: ConfirmedOutput,
  options: ProduceWalletOutputDecisionsOptions,
  claimedOutflowIds: ReadonlySet<string>,
  candidacy: WalletSpendCandidacy,
  feeReadingIds: ReadonlySet<string>,
): event is SelfTransferOutEvent =>
  event.type === "selfTransferOut" &&
  (event.pairingStatus === "pending" || event.pairingStatus === "unpaired") &&
  event.pairedEventId === null &&
  !claimedOutflowIds.has(event.id) &&
  (event.txid === null || output.spentByTxid !== event.txid) &&
  !isOwnOutputOfTheNetShape(event, output, candidacy) &&
  matchesByTxidOrBand(
    event,
    output,
    options.windowMs,
    options.toleranceSats,
    feeReadingIds,
  );

const makeCandidacy = (
  walletId: string,
  outputs: readonly ChainStateUtxo[],
  walletSources: readonly WalletDescriptorRecord[],
): WalletSpendCandidacy => {
  const { spentRowsByTxid, ownOutputsByTxid } = indexWalletSpendRows(
    outputs,
    walletId,
  );
  const figures = new Map<string, WalletSpendFigure | null>();

  return {
    walletIdsOverTheDescriptor: descriptorGroupIdsOf(walletId, walletSources),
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
};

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

const decideOutputs = (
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
  const candidacy = makeCandidacy(
    options.wallet.id,
    options.outputs,
    options.walletSources,
  );
  const feeReadingIds = feeReadingOutflowIds(options.events);

  for (const output of outputs) {
    const eventId = makeEventId(output);

    if (decidedEventIds.has(eventId)) {
      continue;
    }

    const candidates = options.events.filter((event) =>
      isCandidate(
        event,
        output,
        options,
        claimedOutflowIds,
        candidacy,
        feeReadingIds,
      ),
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

export const produceWalletOutputDecisions = (
  options: ProduceWalletOutputDecisionsOptions,
): WalletOutputDecision[] => {
  const deleted = new Set(options.deletedEventIds);

  return decideOutputs(options).filter(
    (decision) => !deleted.has(decision.receipt.id),
  );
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

const compareSpends = (left: ConfirmedSpend, right: ConfirmedSpend): number =>
  left.spentBlockHeight - right.spentBlockHeight ||
  compareCodeUnits(left.id, right.id);

const spendOutflowOf = (
  rows: readonly [ConfirmedSpend, ...ConfirmedSpend[]],
  ownOutputs: readonly ChainStateUtxo[],
  wallet: Pick<Source, "id" | "label">,
  settlementCurrency: Currency,
  now: number,
): SelfTransferOutEvent | undefined => {
  const figure = deriveWalletSpendFigure({ spentRows: rows, ownOutputs });

  if (figure === null) {
    return undefined;
  }

  const first = rows.reduce((earliest, row) =>
    compareSpends(row, earliest) < 0 ? row : earliest,
  );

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
  const spentByTxid = new Map<string, [ConfirmedSpend, ...ConfirmedSpend[]]>();

  for (const output of options.outputs) {
    if (!isConfirmedSpend(output)) {
      continue;
    }

    const rows = spentByTxid.get(output.spentByTxid);

    if (rows === undefined) {
      spentByTxid.set(output.spentByTxid, [output]);
    } else {
      rows.push(output);
    }
  }

  const outflows: SelfTransferOutEvent[] = [];
  const deletedEventIds = new Set(options.deletedEventIds);

  for (const [txid, rows] of [...spentByTxid.entries()].sort((left, right) =>
    compareCodeUnits(left[0], right[0]),
  )) {
    const eventId = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.walletSpend,
      `${options.wallet.id}:${txid}`,
    );

    if (deletedEventIds.has(eventId)) {
      continue;
    }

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
  const underivedSpends = deriveUnderivedSpends(options.outputs);
  const created = produceWalletSpendOutflows(options);
  const decisions = decideOutputs({
    ...options,
    events: [...options.events, ...created],
  });
  const deletedEventIds = new Set(options.deletedEventIds);
  const receipts = decisions.filter(
    (decision) => !deletedEventIds.has(decision.receipt.id),
  );
  const outflows = new Map<string, SelfTransferOutEvent>();

  for (const decision of decisions) {
    if (decision.outflow !== null) {
      outflows.set(decision.outflow.id, decision.outflow);
    }
  }

  for (const outflow of created) {
    if (!outflows.has(outflow.id)) {
      outflows.set(outflow.id, outflow);
    }
  }

  return { receipts, outflows: [...outflows.values()], underivedSpends };
};

const PROVEN_CHAINS = [0, 1] as const;

const isPendingOutflow = (event: LedgerEvent): event is SelfTransferOutEvent =>
  event.type === "selfTransferOut" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null;

const chainProvesGap = (
  addresses: readonly Address[],
  chain: Address["chain"],
  gapLimit: number,
): boolean => {
  if (!Number.isSafeInteger(gapLimit) || gapLimit < 1) {
    return false;
  }

  const rows = addresses
    .filter((address) => address.chain === chain)
    .sort((left, right) => left.index - right.index);
  const top = rows[rows.length - 1];

  if (top === undefined) {
    return false;
  }

  let expected = top.index;
  let unusedRun = 0;

  for (let position = rows.length - 1; position >= 0; position -= 1) {
    const row = rows[position];

    if (row === undefined || row.index !== expected || row.used) {
      return false;
    }

    unusedRun += 1;
    expected -= 1;

    if (unusedRun >= gapLimit) {
      return true;
    }
  }

  return false;
};

const walletProvesGap = (evidence: WalletEvidence, gapLimit: number): boolean =>
  PROVEN_CHAINS.every((chain) =>
    chainProvesGap(evidence.addresses, chain, gapLimit),
  );

const newestOccurrenceAt = (
  sourceId: string,
  events: readonly LedgerEvent[],
): number | null =>
  events.reduce<number | null>(
    (newest, event) =>
      event.sourceId === sourceId &&
      (newest === null || event.occurredAt > newest)
        ? event.occurredAt
        : newest,
    null,
  );

const isAccounted = (
  source: Source & { kind: Exclude<SourceKind, "manual"> },
  options: ProduceUnpairedOutflowDecisionsOptions,
  evidenceOf: ReadonlyMap<string, WalletEvidence>,
  bound: number,
): boolean => {
  if (source.kind === "wallet") {
    const evidence = evidenceOf.get(source.id);

    return (
      source.lastSyncedAt !== null &&
      source.lastSyncedAt >= bound &&
      evidence !== undefined &&
      walletProvesGap(evidence, options.gapLimit)
    );
  }

  const newest = newestOccurrenceAt(source.id, options.events);

  return newest !== null && newest >= bound;
};

const accountsForTheWindow = (
  outflow: SelfTransferOutEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
  evidenceOf: ReadonlyMap<string, WalletEvidence>,
): boolean => {
  const bound = outflow.occurredAt + options.windowMs;
  const accountingSet = options.sources.filter(
    (source): source is Source & { kind: Exclude<SourceKind, "manual"> } =>
      source.kind !== "manual" && source.id !== outflow.sourceId,
  );

  return (
    accountingSet.length > 0 &&
    accountingSet.every((source) =>
      isAccounted(source, options, evidenceOf, bound),
    )
  );
};

const isInsideWindow = (
  occurredAt: number,
  outflow: SelfTransferOutEvent,
  windowMs: number,
): boolean => Math.abs(occurredAt - outflow.occurredAt) <= windowMs;

const isInsideTolerance = (
  outflow: SelfTransferOutEvent,
  sats: number,
  toleranceSats: number,
  feeReadingIds: ReadonlySet<string>,
): boolean =>
  Math.abs(movedSatsOf(outflow, feeReadingIds) - sats) <= toleranceSats;

const isInboundCandidate = (
  outflow: SelfTransferOutEvent,
  event: LedgerEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
  feeReadingIds: ReadonlySet<string>,
): boolean =>
  event.type === "selfTransferIn" &&
  event.sourceId !== outflow.sourceId &&
  isInsideWindow(event.occurredAt, outflow, options.windowMs) &&
  isInsideTolerance(outflow, event.sats, options.toleranceSats, feeReadingIds);

const isStructurallyCandidate = (
  outflow: SelfTransferOutEvent,
  output: ConfirmedOutput,
  candidacy: WalletSpendCandidacy,
): boolean =>
  (outflow.txid === null || output.spentByTxid !== outflow.txid) &&
  !isOwnOutputOfTheNetShape(outflow, output, candidacy);

const isOutputCandidate = (
  outflow: SelfTransferOutEvent,
  output: ConfirmedOutput,
  candidacy: WalletSpendCandidacy,
  options: ProduceUnpairedOutflowDecisionsOptions,
  feeReadingIds: ReadonlySet<string>,
): boolean =>
  isStructurallyCandidate(outflow, output, candidacy) &&
  matchesByTxidOrBand(
    outflow,
    output,
    options.windowMs,
    options.toleranceSats,
    feeReadingIds,
  );

const isUnclaimedReceipt = (event: LedgerEvent): boolean =>
  isReDecidableReceipt(event) ||
  (event.type === "selfTransferIn" &&
    event.pairingStatus === "pending" &&
    event.pairedEventId === null);

const hasAmountMatchingReDecidableReceipt = (
  outflow: SelfTransferOutEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
  feeReadingIds: ReadonlySet<string>,
): boolean =>
  options.events.some(
    (event) =>
      isReDecidableReceipt(event) &&
      isInsideTolerance(
        outflow,
        event.sats,
        options.toleranceSats,
        feeReadingIds,
      ),
  );

const hasWithholdableReceipt = (
  outflow: SelfTransferOutEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
): boolean => {
  const bound = outflow.occurredAt + options.withholdWindowMs;

  return options.events.some(
    (event) =>
      event.occurredAt >= outflow.occurredAt &&
      event.occurredAt <= bound &&
      isUnclaimedReceipt(event),
  );
};

export const isAssertedReceipt = (event: LedgerEvent): boolean =>
  event.type === "unknownBasisAcquisition" &&
  event.basisProvenance === "estimated";

const assertedReceiptIdentities = (
  events: readonly LedgerEvent[],
): ReadonlySet<string> => {
  const identities = new Set<string>();

  for (const event of events) {
    if (!isAssertedReceipt(event)) {
      continue;
    }

    identities.add(event.id);

    if (event.externalId !== null) {
      identities.add(event.externalId);
    }
  }

  return identities;
};

const someWalletOutput = (
  options: ProduceUnpairedOutflowDecisionsOptions,
  candidacies: ReadonlyMap<string, WalletSpendCandidacy>,
  matches: (
    output: ConfirmedOutput,
    candidacy: WalletSpendCandidacy,
  ) => boolean,
): boolean =>
  options.wallets.some((wallet) => {
    const candidacy = candidacies.get(wallet.walletId);

    return (
      candidacy !== undefined &&
      wallet.outputs.some(
        (output) => isConfirmed(output) && matches(output, candidacy),
      )
    );
  });

const holdsAssertedReceipt = (
  outflow: SelfTransferOutEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
  candidacies: ReadonlyMap<string, WalletSpendCandidacy>,
): boolean => {
  const identities = assertedReceiptIdentities(options.events);

  if (identities.size === 0) {
    return false;
  }

  return someWalletOutput(
    options,
    candidacies,
    (output, candidacy) =>
      isStructurallyCandidate(outflow, output, candidacy) &&
      (identities.has(makeEventId(output)) ||
        identities.has(makeExternalId(output))),
  );
};

const hasCandidate = (
  outflow: SelfTransferOutEvent,
  options: ProduceUnpairedOutflowDecisionsOptions,
  candidacies: ReadonlyMap<string, WalletSpendCandidacy>,
  feeReadingIds: ReadonlySet<string>,
): boolean => {
  if (
    options.events.some((event) =>
      isInboundCandidate(outflow, event, options, feeReadingIds),
    )
  ) {
    return true;
  }

  return someWalletOutput(options, candidacies, (output, candidacy) =>
    isOutputCandidate(outflow, output, candidacy, options, feeReadingIds),
  );
};

export const produceUnpairedOutflowDecisions = (
  options: ProduceUnpairedOutflowDecisionsOptions,
): SelfTransferOutEvent[] => {
  const evidenceOf = new Map<string, WalletEvidence>(
    options.wallets.map((wallet) => [wallet.walletId, wallet]),
  );
  const candidacies = new Map<string, WalletSpendCandidacy>(
    options.wallets.map((wallet) => [
      wallet.walletId,
      makeCandidacy(wallet.walletId, wallet.outputs, options.walletSources),
    ]),
  );
  const decisions: SelfTransferOutEvent[] = [];
  const feeReadingIds = feeReadingOutflowIds(options.events);

  for (const event of options.events) {
    if (!isPendingOutflow(event)) {
      continue;
    }

    if (!accountsForTheWindow(event, options, evidenceOf)) {
      continue;
    }

    if (hasCandidate(event, options, candidacies, feeReadingIds)) {
      continue;
    }

    if (hasWithholdableReceipt(event, options)) {
      continue;
    }

    if (hasAmountMatchingReDecidableReceipt(event, options, feeReadingIds)) {
      continue;
    }

    if (holdsAssertedReceipt(event, options, candidacies)) {
      continue;
    }

    decisions.push({
      ...event,
      pairingStatus: "unpaired",
      updatedAt: options.now,
    });
  }

  return decisions.sort((left, right) => compareCodeUnits(left.id, right.id));
};
