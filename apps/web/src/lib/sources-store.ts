import type { Source, SourceKind } from "@zk-sats/core";
import { makeDemoSources } from "@zk-sats/core/fixtures";

export type NewSource = {
  kind: SourceKind;
  label: string;
};

let sources: Source[] = makeDemoSources();
let sequence = 0;

export const resetSourcesStore = (): void => {
  sources = makeDemoSources();
  sequence = 0;
};

export const listSources = (): Source[] => [...sources];

export const addSource = ({ kind, label }: NewSource): Source => {
  sequence += 1;

  const now = Date.now();
  const source: Source = {
    id: `src_added_${sequence}`,
    kind,
    label,
    status: "active",
    lastSyncedAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };

  sources = [source, ...sources];

  return source;
};

export const removeSource = (id: string): Source[] => {
  sources = sources.filter((source) => source.id !== id);

  return [...sources];
};

export const clearSources = (): Source[] => {
  sources = [];

  return [];
};
