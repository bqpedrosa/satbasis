import type { LedgerEvent } from "../contract";
import type { Lots } from "./lots";
import type { LotStrategy } from "./strategy";
import { advanceTo, createLotState, orderLog, summariseLots } from "./walk";

export const computeLots = (
  events: readonly LedgerEvent[],
  strategy: LotStrategy,
): Lots => {
  const walk = orderLog(events, strategy);
  const state = createLotState();

  advanceTo(state, walk, 0, Number.POSITIVE_INFINITY);

  return summariseLots(state);
};
