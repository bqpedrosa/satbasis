import type { BasisProvenance } from "../contract";

export type Lot = {
  acquisitionEventId: string;
  acquiredAt: number;
  sourceId: string | null;
  sourceLabel: string | null;
  sats: number;
  satsRemaining: number;
  basisMinor: number | null;
  basisProvenance: BasisProvenance;
};

export type MovementSummary = {
  groupId: string;
  outflowSats: number;
  outflowNetSats: number;
  inflowSats: number;
  feeResidualSats: number;
  feeResidualBasisMinor: number | null;
};

export type Lots = {
  lots: Lot[];
  totalBasisMinor: number;
  unknownBasisSats: number;
  pendingOutflowSats: number;
  pendingOutflowEventIds: string[];
  brokenPairEventIds: string[];
  unbackedSats: number;
  movements: MovementSummary[];
};

export type LotOpening = {
  id: string;
  occurredAt: number;
  sourceId: string | null;
  sourceLabel: string | null;
  sats: number;
};

export const makeLot = (
  opening: LotOpening,
  basisMinor: number | null,
  basisProvenance: BasisProvenance,
): Lot => ({
  acquisitionEventId: opening.id,
  acquiredAt: opening.occurredAt,
  sourceId: opening.sourceId,
  sourceLabel: opening.sourceLabel,
  sats: opening.sats,
  satsRemaining: opening.sats,
  basisMinor,
  basisProvenance,
});
