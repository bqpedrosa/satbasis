import { z } from "zod";
import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  TransferEvent,
} from "../contract";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "./id";

export const transferGroupSchema = z.object({
  id: z.string().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  outflowEventIds: z.array(z.string().min(1)).min(1),
  inflowEventIds: z.array(z.string().min(1)).min(1),
  redecidedInflowIds: z.array(z.string().min(1)).default([]),
});

export type TransferGroup = z.infer<typeof transferGroupSchema>;

const isTransferEvent = (event: LedgerEvent): event is TransferEvent =>
  event.type === "selfTransferOut" || event.type === "selfTransferIn";

export const compareLedgerEvents = (
  left: LedgerEvent,
  right: LedgerEvent,
): number =>
  left.occurredAt - right.occurredAt ||
  (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

export const effectiveFeeSats = (outflow: SelfTransferOutEvent): number =>
  Math.min(outflow.feeSats ?? 0, outflow.sats);

export const feeReadingOutflowIds = (
  events: readonly LedgerEvent[],
): ReadonlySet<string> => {
  const reading = new Set<string>();
  const transactions = new Set<string>();

  for (const outflow of events
    .filter(
      (event): event is SelfTransferOutEvent =>
        event.type === "selfTransferOut",
    )
    .sort(compareLedgerEvents)) {
    if (outflow.txid === null) {
      reading.add(outflow.id);
      continue;
    }

    if (transactions.has(outflow.txid)) {
      continue;
    }

    transactions.add(outflow.txid);
    reading.add(outflow.id);
  }

  return reading;
};

const feeSatsOf = (
  outflow: SelfTransferOutEvent,
  feeReadingIds: ReadonlySet<string>,
): number => (feeReadingIds.has(outflow.id) ? effectiveFeeSats(outflow) : 0);

export const movedSatsOf = (
  outflow: SelfTransferOutEvent,
  feeReadingIds: ReadonlySet<string>,
): number => outflow.sats - feeSatsOf(outflow, feeReadingIds);

export type MovementReading = {
  outcome: "accepted";
  outflowSats: number;
  outflowNetSats: number;
  inflowSats: number;
  unplacedSats: number;
};

export type MovementRefusal = {
  outcome: "refused";
  outflowSats: number;
  outflowNetSats: number;
  inflowSats: number;
  excessSats: number;
  message: string;
};

export type Movement = MovementReading | MovementRefusal;

const sumMoved = (
  outflows: readonly SelfTransferOutEvent[],
  feeReadingIds: ReadonlySet<string>,
): number =>
  outflows.reduce(
    (total, outflow) => total + movedSatsOf(outflow, feeReadingIds),
    0,
  );

const sumSats = (members: readonly TransferEvent[]): number =>
  members.reduce((total, member) => total + member.sats, 0);

export const readMovement = (members: readonly TransferEvent[]): Movement => {
  const outflows = members.filter(
    (member): member is SelfTransferOutEvent =>
      member.type === "selfTransferOut",
  );
  const feeReadingIds = feeReadingOutflowIds(outflows);
  const outflowSats = sumSats(outflows);
  const outflowNetSats = sumMoved(outflows, feeReadingIds);
  const inflowSats = sumSats(
    members.filter((member) => member.type === "selfTransferIn"),
  );

  if (inflowSats > outflowNetSats) {
    const excessSats = inflowSats - outflowNetSats;

    return {
      outcome: "refused",
      outflowSats,
      outflowNetSats,
      inflowSats,
      excessSats,
      message: `the movement would create ${excessSats} sats: its inflows exceed its outflows' net by ${excessSats} sats`,
    };
  }

  return {
    outcome: "accepted",
    outflowSats,
    outflowNetSats,
    inflowSats,
    unplacedSats: outflowNetSats - inflowSats,
  };
};

export type MovementSegment = {
  inflowId: string;
  sats: number;
};

export type MovementEntry = {
  outflowId: string;
  movedSats: number;
  segments: MovementSegment[];
  residualSats: number;
};

export type MovementPlan = {
  reading: Movement;
  entries: MovementEntry[];
};

export const planMovement = (
  members: readonly TransferEvent[],
): MovementPlan => {
  const outflows = members
    .filter(
      (member): member is SelfTransferOutEvent =>
        member.type === "selfTransferOut",
    )
    .sort(compareLedgerEvents);
  const feeReadingIds = feeReadingOutflowIds(outflows);
  const inflows = members
    .filter(
      (member): member is SelfTransferInEvent =>
        member.type === "selfTransferIn",
    )
    .sort(compareLedgerEvents);
  let inflowIndex = 0;
  let inflowRemaining = inflows[0]?.sats ?? 0;

  const entries = outflows.map((outflow): MovementEntry => {
    const movedSats = movedSatsOf(outflow, feeReadingIds);
    const segments: MovementSegment[] = [];
    let left = movedSats;

    while (left > 0 && inflowIndex < inflows.length) {
      const inflow = inflows[inflowIndex] as SelfTransferInEvent;
      const take = Math.min(left, inflowRemaining);

      if (take > 0) {
        segments.push({ inflowId: inflow.id, sats: take });
        left -= take;
        inflowRemaining -= take;
      }

      if (inflowRemaining === 0) {
        inflowIndex += 1;
        inflowRemaining = inflows[inflowIndex]?.sats ?? 0;
      }
    }

    return { outflowId: outflow.id, movedSats, segments, residualSats: left };
  });

  return { reading: readMovement(members), entries };
};

export type ApplicableGroup = {
  group: TransferGroup;
  plan: MovementPlan;
  members: TransferEvent[];
  inflowById: ReadonlyMap<string, SelfTransferInEvent>;
};

const compareGroups = (left: TransferGroup, right: TransferGroup): number =>
  left.createdAt - right.createdAt ||
  (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

const membersOf = (
  group: TransferGroup,
  byId: ReadonlyMap<string, LedgerEvent>,
): TransferEvent[] | null => {
  const outflowIds = group.outflowEventIds;
  const inflowIds = group.inflowEventIds;
  const allIds = [...outflowIds, ...inflowIds];

  if (new Set(allIds).size !== allIds.length) {
    return null;
  }

  const members: TransferEvent[] = [];

  for (const id of outflowIds) {
    const event = byId.get(id);

    if (
      event === undefined ||
      event.type !== "selfTransferOut" ||
      event.pairingStatus !== "paired" ||
      event.pairedEventId !== null
    ) {
      return null;
    }

    members.push(event);
  }

  for (const id of inflowIds) {
    const event = byId.get(id);

    if (
      event === undefined ||
      event.type !== "selfTransferIn" ||
      event.pairingStatus !== "paired" ||
      event.pairedEventId !== null
    ) {
      return null;
    }

    members.push(event);
  }

  return members;
};

export const resolveGroups = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
): ApplicableGroup[] => {
  const byId = new Map(events.map((event) => [event.id, event]));
  const claimed = new Set<string>();
  const applicable: ApplicableGroup[] = [];

  for (const group of [...groups].sort(compareGroups)) {
    const members = membersOf(group, byId);

    if (members === null || members.some((member) => claimed.has(member.id))) {
      continue;
    }

    const plan = planMovement(members);

    if (plan.reading.outcome !== "accepted") {
      continue;
    }

    for (const member of members) {
      claimed.add(member.id);
    }

    applicable.push({
      group,
      plan,
      members,
      inflowById: new Map(
        members
          .filter(
            (member): member is SelfTransferInEvent =>
              member.type === "selfTransferIn",
          )
          .map((member) => [member.id, member]),
      ),
    });
  }

  return applicable;
};

export const groupIdOfMembers = (memberIds: readonly string[]): string =>
  makeLedgerEventId(
    LEDGER_EVENT_ID_NAMESPACE.transferGroup,
    [...memberIds].sort().join("|"),
  );

export type GroupWriteResult =
  | { outcome: "written"; events: LedgerEvent[]; group: TransferGroup }
  | { outcome: "refused"; excessSats: number; message: string }
  | { outcome: "invalid" };

export type GroupLedgerEventsInput = {
  events: readonly LedgerEvent[];
  groups: readonly TransferGroup[];
  outflowIds: readonly string[];
  inflowIds: readonly string[];
  redecidedInflowIds?: readonly string[];
  now: number;
};

export const claimedEventIds = (
  groups: readonly TransferGroup[],
): Set<string> =>
  new Set(
    groups.flatMap((group) => [
      ...group.outflowEventIds,
      ...group.inflowEventIds,
    ]),
  );

export const isOpenOutflow = (
  event: LedgerEvent | undefined,
): event is SelfTransferOutEvent =>
  event !== undefined &&
  event.type === "selfTransferOut" &&
  event.pairingStatus === "pending" &&
  event.pairedEventId === null;

export const isOpenInflow = (
  event: LedgerEvent | undefined,
): event is SelfTransferInEvent =>
  event !== undefined &&
  event.type === "selfTransferIn" &&
  event.pairedEventId === null &&
  (event.pairingStatus === "pending" || event.pairingStatus === "paired");

export const groupLedgerEvents = ({
  events,
  groups,
  outflowIds,
  inflowIds,
  redecidedInflowIds = [],
  now,
}: GroupLedgerEventsInput): GroupWriteResult => {
  if (outflowIds.length === 0 || inflowIds.length === 0) {
    return { outcome: "invalid" };
  }

  const byId = new Map(events.map((event) => [event.id, event]));
  const claimed = claimedEventIds(groups);
  const allIds = [...outflowIds, ...inflowIds];

  if (
    new Set(allIds).size !== allIds.length ||
    allIds.some((id) => claimed.has(id)) ||
    !outflowIds.every((id) => isOpenOutflow(byId.get(id))) ||
    !inflowIds.every((id) => isOpenInflow(byId.get(id))) ||
    !redecidedInflowIds.every((id) => inflowIds.includes(id))
  ) {
    return { outcome: "invalid" };
  }

  const outflows = outflowIds.map((id) => byId.get(id) as SelfTransferOutEvent);
  const inflows = inflowIds.map((id) => byId.get(id) as SelfTransferInEvent);
  const reading = readMovement([...outflows, ...inflows]);

  if (reading.outcome === "refused") {
    return {
      outcome: "refused",
      excessSats: reading.excessSats,
      message: reading.message,
    };
  }

  const orderedOutflowIds = [...outflows]
    .sort(compareLedgerEvents)
    .map((event) => event.id);
  const orderedInflowIds = [...inflows]
    .sort(compareLedgerEvents)
    .map((event) => event.id);
  const memberIds = new Set(allIds);
  const group: TransferGroup = {
    id: groupIdOfMembers(allIds),
    createdAt: now,
    updatedAt: now,
    outflowEventIds: orderedOutflowIds,
    inflowEventIds: orderedInflowIds,
    redecidedInflowIds: orderedInflowIds.filter((id) =>
      redecidedInflowIds.includes(id),
    ),
  };

  return {
    outcome: "written",
    group,
    events: events.map((event) =>
      memberIds.has(event.id) && isTransferEvent(event)
        ? {
            ...event,
            pairingStatus: "paired",
            pairedEventId: null,
            updatedAt: now,
          }
        : event,
    ),
  };
};

export type UngroupLedgerEventsInput = {
  events: readonly LedgerEvent[];
  groups: readonly TransferGroup[];
  groupId: string;
  now: number;
};

const toPending = <T extends TransferEvent>(event: T, now: number): T => ({
  ...event,
  pairingStatus: "pending",
  pairedEventId: null,
  updatedAt: now,
});

const toReceipt = (event: SelfTransferInEvent, now: number): LedgerEvent => ({
  id: event.id,
  type: "unknownBasisAcquisition",
  occurredAt: event.occurredAt,
  updatedAt: now,
  settlementCurrency: event.settlementCurrency,
  sats: event.sats,
  feeSats: event.feeSats,
  description: event.description,
  note: event.note,
  sourceId: event.sourceId,
  sourceLabel: event.sourceLabel,
  counterparty: event.counterparty,
  externalId: event.externalId,
  txid: event.txid,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

export const ungroupLedgerEvents = ({
  events,
  groups,
  groupId,
  now,
}: UngroupLedgerEventsInput): {
  events: LedgerEvent[];
  group: TransferGroup;
} | null => {
  const group = groups.find((candidate) => candidate.id === groupId);

  if (group === undefined) {
    return null;
  }

  const outflowIds = new Set(group.outflowEventIds);
  const redecided = new Set(group.redecidedInflowIds);
  const inflowIds = new Set(group.inflowEventIds);

  return {
    group,
    events: events.map((event) => {
      if (outflowIds.has(event.id) && event.type === "selfTransferOut") {
        return toPending(event, now);
      }

      if (inflowIds.has(event.id) && event.type === "selfTransferIn") {
        return redecided.has(event.id)
          ? toReceipt(event, now)
          : toPending(event, now);
      }

      return event;
    }),
  };
};
