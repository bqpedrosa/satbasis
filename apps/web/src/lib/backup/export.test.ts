import { describe, expect, it } from "vitest";
import { decryptBackup, readBackupHeader } from "@/lib/backup";
import {
  listDeposits,
  listEvents,
  upsertDeposits,
  upsertEvents,
} from "@/lib/db";
import {
  makeBackupDeps,
  makeDeposit,
  makeLedgerEvents,
  makeSource,
} from "../../test/backup-fixtures";
import { backupFileName, createBackup } from "./export";

describe("backupFileName", () => {
  it("names the file for the export date in UTC", () => {
    expect(backupFileName(1_700_000_000_000)).toBe(
      "zk-sats-backup-2023-11-14.zksats",
    );
  });
});

describe("createBackup", () => {
  it("returns the named bytes and stamps the header with the export time", async () => {
    const { fileName, bytes } = await createBackup("passphrase", {
      deps: makeBackupDeps(),
      iterations: 1_000,
      now: 1_700_000_000_000,
    });

    expect(fileName).toBe("zk-sats-backup-2023-11-14.zksats");
    expect(readBackupHeader(bytes).exportedAt).toBe(1_700_000_000_000);
  });

  it("C11 — assembles the payload from the ports before encrypting", async () => {
    const base = makeBackupDeps();
    const deps = {
      ...base,
      deposits: {
        ...base.deposits,
        listDeposits: async () => [makeDeposit()],
      },
      sources: {
        ...base.sources,
        listSources: async () => [makeSource()],
        listWalletDescriptors: async () => [
          { sourceId: "src_wallet", descriptor: "zpub", createdAt: 1 },
        ],
      },
      ledger: {
        ...base.ledger,
        listEvents: async () => makeLedgerEvents(),
        listDeletedEvents: async () => [
          { id: "evt_deleted", deletedAt: 1_700_000_600_000 },
        ],
      },
    };

    const { bytes } = await createBackup("passphrase", {
      deps,
      iterations: 1_000,
    });
    const restored = await decryptBackup(bytes, "passphrase");

    expect(restored.events).toEqual(makeLedgerEvents());
    expect(restored.deposits).toEqual([makeDeposit()]);
    expect(restored.sources).toEqual([{ ...makeSource(), descriptor: "zpub" }]);
    expect(restored.deletedEvents).toEqual([
      { id: "evt_deleted", deletedAt: 1_700_000_600_000 },
    ]);
  });

  it("leaves the ledger and deposits unchanged", async () => {
    await upsertEvents(makeLedgerEvents());
    await upsertDeposits([makeDeposit()]);
    const beforeEvents = await listEvents();
    const beforeDeposits = await listDeposits();

    await createBackup("passphrase", { iterations: 1_000 });

    expect(await listEvents()).toEqual(beforeEvents);
    expect(await listDeposits()).toEqual(beforeDeposits);
  });
});
