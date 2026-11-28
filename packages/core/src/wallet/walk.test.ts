import { describe, expect, it } from "vitest";
import { addressSchema } from "../contract";
import { DEMO_WALLET_DESCRIPTOR } from "../fixtures";
import {
  CHAIN_BOUNDARY_STATES,
  completedChainWalk,
  DEEPER_ADDRESS_LIMIT,
  deriveChain,
  deriveWalletChains,
  initialGapWalk,
} from "./walk";

const ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, offset) => from + offset);

const BOUNDARY_CASES = [
  {
    label: "an empty chain at the default limit",
    used: [],
    limit: 20,
    last: 19,
    state: "complete",
    highest: null,
    usedCount: 0,
    boundaryUsed: false,
  },
  {
    label: "a single used index with the gap proven at the limit",
    used: [0],
    limit: 21,
    last: 20,
    state: "complete",
    highest: 0,
    usedCount: 1,
    boundaryUsed: false,
  },
  {
    label: "a single used index with the gap one address short",
    used: [0],
    limit: 20,
    last: 19,
    state: "limitReachedBoundaryUnused",
    highest: 0,
    usedCount: 1,
    boundaryUsed: false,
  },
  {
    label: "six used indices with the gap proven inside the limit",
    used: range(0, 5),
    limit: 26,
    last: 25,
    state: "complete",
    highest: 5,
    usedCount: 6,
    boundaryUsed: false,
  },
  {
    label: "six used indices with the limit one address short of the gap",
    used: range(0, 5),
    limit: 25,
    last: 24,
    state: "limitReachedBoundaryUnused",
    highest: 5,
    usedCount: 6,
    boundaryUsed: false,
  },
  {
    label: "usage up to the address before the boundary",
    used: range(0, 18),
    limit: 20,
    last: 19,
    state: "limitReachedBoundaryUnused",
    highest: 18,
    usedCount: 19,
    boundaryUsed: false,
  },
  {
    label: "usage filling the limit",
    used: range(0, 19),
    limit: 20,
    last: 19,
    state: "limitReachedBoundaryUsed",
    highest: 19,
    usedCount: 20,
    boundaryUsed: true,
  },
  {
    label: "a deeper scan of a wallet used up to index five",
    used: range(0, 5),
    limit: DEEPER_ADDRESS_LIMIT,
    last: 25,
    state: "complete",
    highest: 5,
    usedCount: 6,
    boundaryUsed: false,
  },
  {
    label: "usage filling the raised limit",
    used: range(0, DEEPER_ADDRESS_LIMIT - 1),
    limit: DEEPER_ADDRESS_LIMIT,
    last: DEEPER_ADDRESS_LIMIT - 1,
    state: "limitReachedBoundaryUsed",
    highest: DEEPER_ADDRESS_LIMIT - 1,
    usedCount: DEEPER_ADDRESS_LIMIT,
    boundaryUsed: true,
  },
];

describe("deriveChain", () => {
  it.each(BOUNDARY_CASES)(
    "walks $label to $state",
    ({ used, limit, last, state, highest, usedCount, boundaryUsed }) => {
      const walk = deriveChain(ACCOUNT, 0, { usedIndices: used, limit });

      expect(walk.chain).toBe(0);
      expect(walk.state).toBe(state);
      expect(walk.scannedCount).toBe(last + 1);
      expect(walk.addresses.map((address) => address.index)).toEqual(
        range(0, last),
      );
      expect(walk.highestUsedIndex).toBe(highest);
      expect(walk.usedCount).toBe(usedCount);
      expect(walk.boundaryUsed).toBe(boundaryUsed);
    },
  );

  it("reports exactly the four exported boundary states", () => {
    const states = new Set([
      ...BOUNDARY_CASES.map(
        (boundaryCase) =>
          deriveChain(ACCOUNT, 0, {
            usedIndices: boundaryCase.used,
            limit: boundaryCase.limit,
          }).state,
      ),
      completedChainWalk(
        0,
        deriveChain(ACCOUNT, 0, { limit: 4 }).addresses,
        initialGapWalk(),
        true,
      ).state,
    ]);

    expect(states).toEqual(new Set(CHAIN_BOUNDARY_STATES));
  });

  it("reports a walk that stopped at an unanswered index as inconclusive", () => {
    const observed = deriveChain(ACCOUNT, 0, { limit: 3 });
    const stopped = completedChainWalk(
      0,
      observed.addresses,
      initialGapWalk(),
      true,
    );

    expect(stopped.state).toBe("inconclusive");
    expect(stopped.scannedCount).toBe(3);
    expect(stopped.usedCount).toBe(0);
    expect(stopped.highestUsedIndex).toBeNull();
    expect(stopped.boundaryUsed).toBe(false);
  });

  it("finishes a walk that committed no address at all", () => {
    const stopped = completedChainWalk(1, [], initialGapWalk(), true);

    expect(stopped).toEqual({
      chain: 1,
      addresses: [],
      state: "inconclusive",
      highestUsedIndex: null,
      usedCount: 0,
      scannedCount: 0,
      boundaryUsed: false,
    });
  });

  it("names 100 as the raised per-chain limit", () => {
    expect(DEEPER_ADDRESS_LIMIT).toBe(100);
  });

  it("applies the default limit of twenty addresses", () => {
    expect(deriveChain(ACCOUNT, 0)).toEqual(
      deriveChain(ACCOUNT, 0, { limit: 20 }),
    );
  });

  it("extends the same derived space when the limit grows", () => {
    const usedIndices = range(0, 30);
    const shallow = deriveChain(ACCOUNT, 1, { usedIndices, limit: 20 });
    const deep = deriveChain(ACCOUNT, 1, { usedIndices, limit: 100 });

    expect(deep.addresses.slice(0, shallow.addresses.length)).toEqual(
      shallow.addresses,
    );
    expect(shallow.state).toBe("limitReachedBoundaryUsed");
    expect(deep.state).toBe("complete");
  });

  it("stops twenty addresses after the highest used index", () => {
    const walk = deriveChain(ACCOUNT, 0, {
      usedIndices: range(0, 18),
      limit: 100,
    });

    expect(walk.scannedCount).toBe(39);
    expect(walk.highestUsedIndex).toBe(18);
    expect(walk.state).toBe("complete");
  });

  it("reports limit-reached-unused when the boundary is one past the usage", () => {
    const walk = deriveChain(ACCOUNT, 0, {
      usedIndices: range(0, 19),
      limit: 21,
    });

    expect(walk.scannedCount).toBe(21);
    expect(walk.state).toBe("limitReachedBoundaryUnused");
    expect(walk.boundaryUsed).toBe(false);
  });

  it("never reports complete below the gap", () => {
    const unused = deriveChain(ACCOUNT, 0, { limit: 19 });
    const fullyUsed = deriveChain(ACCOUNT, 0, {
      usedIndices: range(0, 18),
      limit: 19,
    });

    expect(unused.state).toBe("limitReachedBoundaryUnused");
    expect(unused.scannedCount).toBe(19);
    expect(fullyUsed.state).toBe("limitReachedBoundaryUsed");
  });

  it("derives a single address when the limit is one", () => {
    const walk = deriveChain(ACCOUNT, 0, { limit: 1 });

    expect(walk.addresses).toHaveLength(1);
    expect(walk.scannedCount).toBe(1);
    expect(walk.state).toBe("limitReachedBoundaryUnused");
  });

  it("reports complete when the gap ends exactly at the last allowed index", () => {
    const walk = deriveChain(ACCOUNT, 0, { usedIndices: [0], limit: 21 });

    expect(walk.scannedCount).toBe(21);
    expect(walk.state).toBe("complete");
    expect(walk.boundaryUsed).toBe(false);
  });

  it("returns the whole derived range with used set only where reported", () => {
    const walk = deriveChain(ACCOUNT, 0, { usedIndices: [2], limit: 22 });

    expect(walk.addresses.map((address) => address.index)).toEqual(
      range(0, 21),
    );
    expect(
      walk.addresses
        .filter((address) => address.used)
        .map(({ index }) => index),
    ).toEqual([2]);
  });

  it("counts scanned addresses, used addresses and the highest used index", () => {
    const walk = deriveChain(ACCOUNT, 0, {
      usedIndices: [1, 4, 6],
      limit: 27,
    });

    expect(walk.scannedCount).toBe(27);
    expect(walk.usedCount).toBe(3);
    expect(walk.highestUsedIndex).toBe(6);
  });

  it("ignores a used index past the proven gap", () => {
    const walk = deriveChain(ACCOUNT, 0, {
      usedIndices: [0, 50],
      limit: 100,
    });

    expect(walk.scannedCount).toBe(21);
    expect(walk.highestUsedIndex).toBe(0);
    expect(walk.usedCount).toBe(1);
  });

  it("ignores a used index past the limit", () => {
    const walk = deriveChain(ACCOUNT, 0, { usedIndices: [0, 40], limit: 20 });

    expect(walk.scannedCount).toBe(20);
    expect(walk.highestUsedIndex).toBe(0);
    expect(walk.boundaryUsed).toBe(false);
  });

  it("treats the used indices as a set", () => {
    expect(
      deriveChain(ACCOUNT, 0, { usedIndices: [2, 2, 0], limit: 20 }),
    ).toEqual(deriveChain(ACCOUNT, 0, { usedIndices: [0, 2], limit: 20 }));
  });

  it("returns addresses the contract's address schema accepts", () => {
    const walk = deriveChain(ACCOUNT, 0, { usedIndices: [0], limit: 21 });

    for (const address of walk.addresses) {
      expect(
        addressSchema.omit({ id: true, walletId: true }).parse(address),
      ).toEqual(address);
    }
  });

  it("is a function of the used indices and the limit alone", () => {
    const options = { usedIndices: range(0, 5), limit: 40 };

    expect(deriveChain(ACCOUNT, 1, options)).toEqual(
      deriveChain(ACCOUNT, 1, options),
    );
  });

  it.each([0, -1, 1.5, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses the limit %s before deriving an address",
    (limit) => {
      expect(() => deriveChain(ACCOUNT, 0, { limit })).toThrow(
        /positive integer/,
      );
    },
  );

  it.each([-1, 1.5, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses the used index %s before deriving an address",
    (usedIndex) => {
      expect(() =>
        deriveChain(ACCOUNT, 0, { usedIndices: [usedIndex] }),
      ).toThrow(/non-negative integer/);
    },
  );
});

describe("deriveWalletChains", () => {
  it("walks each chain independently", () => {
    const walk = deriveWalletChains(ACCOUNT, {
      usedIndices: { external: range(0, 19) },
    });

    expect(walk.external.chain).toBe(0);
    expect(walk.external.state).toBe("limitReachedBoundaryUsed");
    expect(walk.internal.chain).toBe(1);
    expect(walk.internal.state).toBe("complete");
    expect(walk.internal.scannedCount).toBe(20);
    expect(walk.internal.usedCount).toBe(0);
    expect(walk.external.addresses[0]?.address).not.toBe(
      walk.internal.addresses[0]?.address,
    );
  });

  it("derives both chains with the default limit when no option is given", () => {
    const walk = deriveWalletChains(ACCOUNT);

    expect(walk.external.scannedCount).toBe(20);
    expect(walk.internal.scannedCount).toBe(20);
    expect(walk.external.state).toBe("complete");
    expect(walk.internal.state).toBe("complete");
  });

  it("walks both chains through the same rule as a single chain", () => {
    const limit = 30;
    const walk = deriveWalletChains(ACCOUNT, {
      usedIndices: { external: [0, 2], internal: [1] },
      limit,
    });

    expect(walk.external).toEqual(
      deriveChain(ACCOUNT, 0, { usedIndices: [0, 2], limit }),
    );
    expect(walk.internal).toEqual(
      deriveChain(ACCOUNT, 1, { usedIndices: [1], limit }),
    );
  });

  it("derives the same space for the same descriptor under two sources", () => {
    const usedIndices = { external: [0, 1] };

    expect(deriveWalletChains({ ...ACCOUNT }, { usedIndices })).toEqual(
      deriveWalletChains(ACCOUNT, { usedIndices }),
    );
  });

  it("refuses an invalid limit and an invalid used index on either chain", () => {
    expect(() => deriveWalletChains(ACCOUNT, { limit: 0 })).toThrow(
      /positive integer/,
    );
    expect(() =>
      deriveWalletChains(ACCOUNT, { usedIndices: { external: [-1] } }),
    ).toThrow(/non-negative integer/);
    expect(() =>
      deriveWalletChains(ACCOUNT, { usedIndices: { internal: [-1] } }),
    ).toThrow(/non-negative integer/);
  });
});
