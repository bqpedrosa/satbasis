import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";

export type LedgerMergeResult = {
  events: LedgerEvent[];
  imported: number;
  updated: number;
  duplicated: number;
  skipped: number;
};

export type LedgerMergeOutcome = {
  event: LedgerEvent;
  changed: boolean;
};

const mergeBaseFields = (stored: LedgerEvent, incoming: LedgerEvent) => {
  const fields = {
    occurredAt: incoming.occurredAt,
    settlementCurrency: incoming.settlementCurrency,
    sats: incoming.sats,
    feeSats: incoming.feeSats ?? stored.feeSats,
    description: incoming.description ?? stored.description,
    externalId: incoming.externalId ?? stored.externalId,
    txid: incoming.txid ?? stored.txid,
  };

  const changed =
    fields.occurredAt !== stored.occurredAt ||
    fields.settlementCurrency !== stored.settlementCurrency ||
    fields.sats !== stored.sats ||
    fields.feeSats !== stored.feeSats ||
    fields.description !== stored.description ||
    fields.externalId !== stored.externalId ||
    fields.txid !== stored.txid;

  return { fields, changed };
};

export const mergeImportedEvent = (
  stored: LedgerEvent,
  incoming: LedgerEvent,
  now: number,
): LedgerMergeOutcome => {
  if (stored.type !== incoming.type) {
    return { event: stored, changed: false };
  }

  const { fields, changed } = mergeBaseFields(stored, incoming);

  switch (incoming.type) {
    case "acquisition": {
      const previous = stored as AcquisitionEvent;
      const nextChanged =
        changed || previous.amountMinor !== incoming.amountMinor;

      if (!nextChanged) {
        return { event: stored, changed: false };
      }

      return {
        event: {
          ...previous,
          ...fields,
          amountMinor: incoming.amountMinor,
          updatedAt: now,
        },
        changed: true,
      };
    }
    case "disposal": {
      const previous = stored as DisposalEvent;
      const nextChanged =
        changed || previous.amountMinor !== incoming.amountMinor;

      if (!nextChanged) {
        return { event: stored, changed: false };
      }

      return {
        event: {
          ...previous,
          ...fields,
          amountMinor: incoming.amountMinor,
          updatedAt: now,
        },
        changed: true,
      };
    }
    case "unknownBasisAcquisition": {
      const previous = stored as UnknownBasisAcquisitionEvent;
      const amountMinor = incoming.amountMinor ?? previous.amountMinor;
      const nextChanged = changed || previous.amountMinor !== amountMinor;

      if (!nextChanged) {
        return { event: stored, changed: false };
      }

      return {
        event: {
          ...previous,
          ...fields,
          amountMinor,
          updatedAt: now,
        },
        changed: true,
      };
    }
    case "selfTransferOut": {
      if (!changed) {
        return { event: stored, changed: false };
      }

      return {
        event: {
          ...(stored as SelfTransferOutEvent),
          ...fields,
          updatedAt: now,
        },
        changed: true,
      };
    }
    case "selfTransferIn": {
      if (!changed) {
        return { event: stored, changed: false };
      }

      return {
        event: {
          ...(stored as SelfTransferInEvent),
          ...fields,
          updatedAt: now,
        },
        changed: true,
      };
    }
  }
};

export const mergeImportedEvents = (
  stored: readonly LedgerEvent[],
  incoming: readonly LedgerEvent[],
  now: number,
  deletedEventIds: readonly string[] = [],
): LedgerMergeResult => {
  const events = [...stored];
  const indexById = new Map(events.map((event, index) => [event.id, index]));
  const deleted = new Set(deletedEventIds);
  let imported = 0;
  let updated = 0;
  let duplicated = 0;
  let skipped = 0;

  for (const event of incoming) {
    if (deleted.has(event.id)) {
      skipped += 1;
      continue;
    }

    const index = indexById.get(event.id);

    if (index === undefined) {
      indexById.set(event.id, events.length);
      events.push(event);
      imported += 1;
      continue;
    }

    const previous = events[index] as LedgerEvent;
    const { event: merged, changed } = mergeImportedEvent(previous, event, now);

    if (changed) {
      events[index] = merged;
      updated += 1;
    } else {
      duplicated += 1;
    }
  }

  return { events, imported, updated, duplicated, skipped };
};
