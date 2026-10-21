import { describe, expect, it } from "vitest";
import { deriveWalletChains } from "../wallet";
import {
  DEMO_CHAIN_ANSWERS,
  DEMO_CHAIN_BOUNDARY_ADDRESS,
  DEMO_CHAIN_FIRST_ADDRESS,
} from "./chain";
import { DEMO_WALLET_DESCRIPTOR } from "./sources";

const WALK = deriveWalletChains({
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
});

const EXTERNAL = WALK.external.addresses.map((address) => address.address);
const INTERNAL = new Set(
  WALK.internal.addresses.map((address) => address.address),
);

describe("the demo chain answers", () => {
  it("answers for addresses the demo descriptor derives", () => {
    const derived = new Set([...EXTERNAL, ...INTERNAL]);

    for (const answer of DEMO_CHAIN_ANSWERS) {
      expect(derived.has(answer.address)).toBe(true);
    }
  });

  it("puts the used boundary address at the end of the external chain", () => {
    expect(EXTERNAL[0]).toBe(DEMO_CHAIN_FIRST_ADDRESS);
    expect(EXTERNAL[19]).toBe(DEMO_CHAIN_BOUNDARY_ADDRESS);
  });

  it("leaves the internal chain untouched", () => {
    expect(
      DEMO_CHAIN_ANSWERS.filter(({ address }) => INTERNAL.has(address)),
    ).toEqual([]);
  });

  it("carries one confirmed and one unconfirmed output", () => {
    const boundary = DEMO_CHAIN_ANSWERS.find(
      ({ address }) => address === DEMO_CHAIN_BOUNDARY_ADDRESS,
    );

    expect(
      boundary?.utxos.map(({ blockHeight, blockTime }) => [
        blockHeight,
        blockTime,
      ]),
    ).toEqual([
      [800_000, 1_700_000_000_000],
      [null, null],
    ]);
  });
});
