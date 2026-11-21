import type { LedgerEvent } from "../contract";
import type { TransferGroup } from "../ledger";
import type { Lots } from "./lots";
import type { LotStrategy } from "./strategy";
import {
  advanceTo,
  createLotState,
  initialMovements,
  orderLog,
  summariseLots,
} from "./walk";

export const computeLots = (
  events: readonly LedgerEvent[],
  strategy: LotStrategy,
  groups: readonly TransferGroup[],
): Lots => {
  const walk = orderLog(events, strategy, groups);
  const state = createLotState(initialMovements(walk));

  advanceTo(state, walk, 0, Number.POSITIVE_INFINITY);

  return summariseLots(state);
};
