import { SOURCE_KINDS, type SourceKind } from "@satbasis/core";

const LEGACY_SOURCE_KINDS = ["strike-api", "strike-csv"] as const;

type LegacySourceKind = (typeof LEGACY_SOURCE_KINDS)[number];

const isLegacySourceKind = (kind: string): kind is LegacySourceKind =>
  LEGACY_SOURCE_KINDS.some((legacy) => legacy === kind);

export const STORED_SOURCE_KINDS = [
  ...SOURCE_KINDS,
  ...LEGACY_SOURCE_KINDS,
] as const;

export type StoredSourceKind = (typeof STORED_SOURCE_KINDS)[number];

export const toSourceKind = (kind: StoredSourceKind): SourceKind =>
  isLegacySourceKind(kind) ? "strike" : kind;
