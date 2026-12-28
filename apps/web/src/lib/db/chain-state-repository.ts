import {
  type Address,
  type ChainStateRepository,
  type ChainStateUtxo,
  makeAddressId,
  makeCoverageId,
  makeUtxoId,
  observeAddress,
  observeUtxo,
  type WalletCoverage,
} from "@satbasis/core";
import { db } from "./client";

const ADDRESS_ID_MISMATCH =
  "A stored address must be keyed by its wallet, chain and index";
const UTXO_ID_MISMATCH =
  "A stored utxo must be keyed by its wallet, transaction id and vout";
const UNKNOWN_ADDRESS =
  "A stored utxo must name an address row of the same wallet";
const COVERAGE_ID_MISMATCH =
  "A stored coverage row must be keyed by its wallet and chain";

const assertAddressId = (address: Address): void => {
  if (address.id !== makeAddressId(address)) {
    throw new Error(ADDRESS_ID_MISMATCH);
  }
};

const assertUtxoId = (utxo: ChainStateUtxo): void => {
  if (utxo.id !== makeUtxoId(utxo)) {
    throw new Error(UTXO_ID_MISMATCH);
  }
};

const assertCoverageId = (coverage: WalletCoverage): void => {
  if (coverage.id !== makeCoverageId(coverage)) {
    throw new Error(COVERAGE_ID_MISMATCH);
  }
};

const assertOwnedAddress = async (utxo: ChainStateUtxo): Promise<void> => {
  const address = await db.addresses.get(utxo.addressId);

  if (address?.walletId !== utxo.walletId) {
    throw new Error(UNKNOWN_ADDRESS);
  }
};

const byChainThenIndex = (left: Address, right: Address): number =>
  left.chain - right.chain || left.index - right.index;

export const recordAddresses = async (
  addresses: readonly Address[],
): Promise<void> => {
  if (addresses.length === 0) {
    return;
  }

  await db.transaction("rw", db.addresses, async () => {
    for (const address of addresses) {
      assertAddressId(address);
    }

    const stored = await db.addresses.bulkGet(
      addresses.map((address) => address.id),
    );
    const merged = addresses.map((address, position) =>
      observeAddress(stored[position], address),
    );

    await db.addresses.bulkPut(merged);
  });
};

export const recordUtxos = async (
  utxos: readonly ChainStateUtxo[],
): Promise<void> => {
  if (utxos.length === 0) {
    return;
  }

  await db.transaction("rw", db.addresses, db.utxos, async () => {
    for (const utxo of utxos) {
      assertUtxoId(utxo);
      await assertOwnedAddress(utxo);
    }

    const stored = await db.utxos.bulkGet(utxos.map((utxo) => utxo.id));
    const merged = utxos.map((utxo, position) =>
      observeUtxo(stored[position], utxo),
    );

    await db.utxos.bulkPut(merged);
  });
};

export const recordCoverage = async (
  coverage: readonly WalletCoverage[],
): Promise<void> => {
  if (coverage.length === 0) {
    return;
  }

  for (const row of coverage) {
    assertCoverageId(row);
  }

  await db.coverage.bulkPut([...coverage]);
};

export const listCoverage = async (
  walletId: string,
): Promise<readonly WalletCoverage[]> =>
  db.coverage.where("walletId").equals(walletId).toArray();

export const listAddresses = async (
  walletId: string,
): Promise<readonly Address[]> => {
  const rows = await db.addresses.where("walletId").equals(walletId).toArray();

  return rows.sort(byChainThenIndex);
};

export const listUtxos = async (
  walletId: string,
): Promise<readonly ChainStateUtxo[]> =>
  db.utxos.where("walletId").equals(walletId).toArray();

export const findAddressesByAddress = async (
  address: string,
): Promise<readonly Address[]> =>
  db.addresses.where("address").equals(address).toArray();

export const findUtxosByLinkedEvent = async (
  eventId: string,
): Promise<readonly ChainStateUtxo[]> =>
  db.utxos.where("linkedEventId").equals(eventId).toArray();

export const removeWalletChainState = async (
  walletId: string,
): Promise<void> => {
  await db.transaction("rw", db.addresses, db.utxos, db.coverage, async () => {
    await db.addresses.where("walletId").equals(walletId).delete();
    await db.utxos.where("walletId").equals(walletId).delete();
    await db.coverage.where("walletId").equals(walletId).delete();
  });
};

export const clearChainState = async (): Promise<void> => {
  await db.transaction("rw", db.addresses, db.utxos, db.coverage, async () => {
    await db.addresses.clear();
    await db.utxos.clear();
    await db.coverage.clear();
  });
};

export const chainStateRepository: ChainStateRepository = {
  recordAddresses,
  recordUtxos,
  recordCoverage,
  listAddresses,
  listUtxos,
  listCoverage,
  findAddressesByAddress,
  findUtxosByLinkedEvent,
  removeWalletChainState,
  clear: clearChainState,
};
