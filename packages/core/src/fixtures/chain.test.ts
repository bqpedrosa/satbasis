import { describe, expect, it } from "vitest";
import { deriveWalletChains, EXTENSION_BATCH_SIZE } from "../wallet";
import {
  DEMO_CHAIN_ANSWERS,
  DEMO_CHAIN_BOUNDARY_ADDRESS,
  DEMO_CHAIN_FIRST_ADDRESS,
  DEMO_CHAIN_LATE_ANSWER,
  DEMO_CHAIN_LATE_IMPORT_HISTORY,
  DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
} from "./chain";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
} from "./sources";

const WALK = deriveWalletChains({
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
});

const EXTERNAL = WALK.external.addresses.map((address) => address.address);
const INTERNAL = new Set(
  WALK.internal.addresses.map((address) => address.address),
);

const LEGACY_WALK = deriveWalletChains({
  descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
  accountType: "legacy",
});

const NESTED_WALK = deriveWalletChains({
  descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
  accountType: "nestedSegwit",
});

const TAPROOT_WALK = deriveWalletChains({
  descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
  accountType: "taproot",
});

const DERIVED = new Set([
  ...EXTERNAL,
  ...INTERNAL,
  ...LEGACY_WALK.external.addresses.map((address) => address.address),
  ...LEGACY_WALK.internal.addresses.map((address) => address.address),
  ...NESTED_WALK.external.addresses.map((address) => address.address),
  ...NESTED_WALK.internal.addresses.map((address) => address.address),
  ...TAPROOT_WALK.external.addresses.map((address) => address.address),
  ...TAPROOT_WALK.internal.addresses.map((address) => address.address),
]);

const answerFor = (address: string) =>
  DEMO_CHAIN_ANSWERS.find((answer) => answer.address === address);

describe("the demo chain answers", () => {
  it("answers for addresses the demo descriptors derive", () => {
    for (const answer of DEMO_CHAIN_ANSWERS) {
      expect(DERIVED.has(answer.address)).toBe(true);
    }
  });

  it("puts the taproot answer at the taproot walk's first external address", () => {
    expect(TAPROOT_WALK.external.addresses[0]?.address).toBe(
      DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
    );
    expect(DEMO_CHAIN_TAPROOT_FIRST_ADDRESS.startsWith("bc1p")).toBe(true);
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

  it("keeps the first address's four-transaction past, newest first", () => {
    const history = answerFor(DEMO_CHAIN_FIRST_ADDRESS)?.history ?? [];

    expect(history.map(({ blockHeight }) => blockHeight)).toEqual([
      700_030, 700_020, 700_010, 700_000,
    ]);
  });

  it("names the first address's two fundings and the spends of both", () => {
    const history = answerFor(DEMO_CHAIN_FIRST_ADDRESS)?.history ?? [];
    const fundings = history.flatMap((transaction) =>
      transaction.vout.flatMap((output, n) =>
        output.address === DEMO_CHAIN_FIRST_ADDRESS
          ? [{ txid: transaction.txid, vout: n, valueSats: output.valueSats }]
          : [],
      ),
    );
    const funded = new Set(fundings.map(({ txid, vout }) => `${txid}:${vout}`));
    const spends = history
      .flatMap((transaction) =>
        transaction.vin.flatMap(({ spentOutpoint }) =>
          spentOutpoint === null ? [] : [spentOutpoint],
        ),
      )
      .filter(({ txid, vout }) => funded.has(`${txid}:${vout}`));

    expect(fundings.map(({ valueSats }) => valueSats)).toEqual([
      20_000, 100_000,
    ]);
    expect(spends).toEqual(fundings.map(({ txid, vout }) => ({ txid, vout })));
    expect(answerFor(DEMO_CHAIN_FIRST_ADDRESS)?.utxos).toEqual([]);
  });

  it("keeps one spent and one held output in the late-import page", () => {
    const funded = DEMO_CHAIN_LATE_IMPORT_HISTORY.flatMap((transaction) =>
      transaction.vout.flatMap((output, n) =>
        output.address === DEMO_CHAIN_FIRST_ADDRESS
          ? [{ txid: transaction.txid, vout: n, valueSats: output.valueSats }]
          : [],
      ),
    );
    const spent = new Set(
      DEMO_CHAIN_LATE_IMPORT_HISTORY.flatMap((transaction) =>
        transaction.vin.flatMap(({ spentOutpoint }) =>
          spentOutpoint === null
            ? []
            : [`${spentOutpoint.txid}:${spentOutpoint.vout}`],
        ),
      ),
    );

    expect(funded.map(({ valueSats }) => valueSats)).toEqual([20_000, 100_000]);
    expect(
      funded.map(({ txid, vout }) => spent.has(`${txid}:${vout}`)),
    ).toEqual([false, true]);
  });

  it("carries one confirmed and one unconfirmed output", () => {
    const boundary = answerFor(DEMO_CHAIN_BOUNDARY_ADDRESS);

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

  it("names every stored output at the index its history page gives it", () => {
    for (const answer of DEMO_CHAIN_ANSWERS) {
      for (const utxo of answer.utxos) {
        const transaction = answer.history.find(
          ({ txid }) => txid === utxo.txid,
        );
        const output = transaction?.vout[utxo.vout];

        expect(output?.valueSats).toBe(utxo.valueSats);
        expect(output?.address).toBe(answer.address);
        expect(transaction?.blockHeight).toBe(utxo.blockHeight);
        expect(transaction?.blockTime).toBe(utxo.blockTime);
      }
    }
  });

  it("answers the late receive at external index 21, past the default walk", () => {
    const beyond = deriveWalletChains(
      { descriptor: DEMO_WALLET_DESCRIPTOR, accountType: "nativeSegwit" },
      { usedIndices: { external: [19] }, limit: EXTENSION_BATCH_SIZE },
    );

    expect(beyond.external.addresses).toHaveLength(40);
    expect(beyond.external.addresses[21]?.address).toBe(
      DEMO_CHAIN_LATE_ANSWER.address,
    );
    expect(DEMO_CHAIN_LATE_ANSWER.utxos).toEqual([
      expect.objectContaining({ valueSats: 25_000, blockHeight: 800_100 }),
    ]);
  });

  it("pays every output that is not the address's own to an address it does not derive", () => {
    for (const answer of DEMO_CHAIN_ANSWERS) {
      for (const transaction of answer.history) {
        for (const output of transaction.vout) {
          if (output.address === answer.address) {
            continue;
          }

          expect(output.address === null || !DERIVED.has(output.address)).toBe(
            true,
          );
        }
      }
    }
  });
});
