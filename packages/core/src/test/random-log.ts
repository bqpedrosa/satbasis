import type { LedgerEvent } from "../contract";
import {
  makeAcquisition,
  makeDisposal,
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "./ledger-events";

export const makeSeededRandom = (seed: number) => {
  let state = seed % 2_147_483_647;

  if (state <= 0) {
    state += 2_147_483_646;
  }

  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
};

export const randomInt = (
  random: () => number,
  minimum: number,
  maximum: number,
): number => minimum + Math.floor(random() * (maximum - minimum + 1));

export const makeRandomLog = (seed: number, count: number): LedgerEvent[] => {
  const random = makeSeededRandom(seed);
  const events: LedgerEvent[] = [];

  for (let index = 0; index < count; index += 1) {
    const occurredAt = randomInt(random, 1, 20);
    const sats = randomInt(random, 1, 1_000);
    const id = `evt_${index.toString().padStart(3, "0")}`;
    const roll = random();

    if (roll < 0.45) {
      events.push(
        makeAcquisition({
          id,
          occurredAt,
          sats,
          amountMinor: randomInt(random, 0, 50_000),
        }),
      );
    } else if (roll < 0.6) {
      events.push(
        makeUnknownBasisAcquisition({
          id,
          occurredAt,
          sats,
          amountMinor: random() < 0.5 ? null : randomInt(random, 0, 50_000),
        }),
      );
    } else if (roll < 0.8) {
      events.push(
        makeDisposal({
          id,
          occurredAt,
          sats: randomInt(random, 0, 1_000),
        }),
      );
    } else if (roll < 0.9) {
      events.push(
        makeInflow({ id, occurredAt, sats, pairingStatus: "pending" }),
      );
    } else {
      events.push(
        makeOutflow({
          id,
          occurredAt,
          sats: randomInt(random, 0, 1_000),
          pairingStatus: "unpaired",
        }),
      );
    }
  }

  return events;
};

export const shuffled = (
  events: readonly LedgerEvent[],
  seed: number,
): LedgerEvent[] => {
  const random = makeSeededRandom(seed);
  const copy = [...events];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = copy[index] as LedgerEvent;
    copy[index] = copy[swap] as LedgerEvent;
    copy[swap] = current;
  }

  return copy;
};
