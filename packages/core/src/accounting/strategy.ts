import type { Lot } from "./lots";

export type LotStrategy = {
  select: (lots: readonly Lot[]) => readonly Lot[];
};

export const FIFO_LOT_STRATEGY: LotStrategy = {
  select: (lots) => [...lots],
};
