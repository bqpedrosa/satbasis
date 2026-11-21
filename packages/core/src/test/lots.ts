import type { Lot } from "../accounting";

export const makeLotFixture = (overrides: Partial<Lot> = {}): Lot => ({
  acquisitionEventId: "evt_buy",
  acquiredAt: 1_000,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  sats: 1_000,
  satsRemaining: 1_000,
  basisMinor: 5_000,
  basisProvenance: "recorded",
  ...overrides,
});
