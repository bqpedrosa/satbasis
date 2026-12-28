import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";

const { restoreBackup } = vi.hoisted(() => ({ restoreBackup: vi.fn() }));

vi.mock("@/lib/backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/backup")>();

  return { ...actual, restoreBackup };
});

import { RestoreError } from "@/lib/backup";
import { useBackupRestore } from "./use-backup-restore";

const PASSPHRASE = "correct horse battery staple";

const backupFile = (name = "satbasis-backup-2023-11-14.satbasis"): File =>
  new File([new Uint8Array([1, 2, 3])], name);

const renderRestore = () => {
  const queryClient = createQueryClient();

  return {
    queryClient,
    ...renderHook(() => useBackupRestore(), {
      wrapper: createQueryWrapper(queryClient),
    }),
  };
};

beforeEach(() => {
  restoreBackup.mockReset();
});

describe("useBackupRestore", () => {
  it("hands the file's bytes and the passphrase to the restore seam", async () => {
    restoreBackup.mockResolvedValue(undefined);
    const { result } = renderRestore();
    let restored = false;

    await act(async () => {
      restored = await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(restored).toBe(true);
    expect(result.current.failure).toBeNull();
    expect(result.current.isPending).toBe(false);
    expect(restoreBackup).toHaveBeenCalledWith(
      new Uint8Array([1, 2, 3]),
      PASSPHRASE,
    );
  });

  it("hands a legacy .zksats file's bytes to the same restore seam", async () => {
    restoreBackup.mockResolvedValue(undefined);
    const { result } = renderRestore();

    await act(async () => {
      await result.current.restoreBackup(
        backupFile("zk-sats-backup-2023-11-14.zksats"),
        PASSPHRASE,
      );
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(restoreBackup).toHaveBeenNthCalledWith(
      1,
      new Uint8Array([1, 2, 3]),
      PASSPHRASE,
    );
    expect(restoreBackup).toHaveBeenNthCalledWith(
      2,
      new Uint8Array([1, 2, 3]),
      PASSPHRASE,
    );
  });

  it("clears the query and mutation caches after a successful restore", async () => {
    restoreBackup.mockResolvedValue(undefined);
    const { result, queryClient } = renderRestore();

    queryClient.setQueryData(["sources"], [{ id: "stale" }]);

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it("reports the reason a restore failed", async () => {
    restoreBackup.mockRejectedValue(new RestoreError("corrupt"));
    const { result } = renderRestore();
    let restored = true;

    await act(async () => {
      restored = await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(restored).toBe(false);
    expect(result.current.failure).toBe("corrupt");
  });

  it("reports an unexpected failure as a failed restore", async () => {
    restoreBackup.mockRejectedValue(new Error("disk on fire"));
    const { result } = renderRestore();

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(result.current.failure).toBe("failed");
  });

  it("clears the failure when asked to", async () => {
    restoreBackup.mockRejectedValue(new RestoreError("unreadable"));
    const { result } = renderRestore();

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });
    act(() => {
      result.current.resetFailure();
    });

    expect(result.current.failure).toBeNull();
  });

  it("stays pending until the restore settles", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    restoreBackup.mockReturnValue(gate);

    const { result } = renderRestore();
    let pending: Promise<boolean> = Promise.resolve(true);

    act(() => {
      pending = result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(result.current.isPending).toBe(true);

    await act(async () => {
      release();
      await pending;
    });

    expect(result.current.isPending).toBe(false);
  });

  it("clears a previous failure when the next restore starts", async () => {
    restoreBackup.mockRejectedValueOnce(new RestoreError("corrupt"));
    restoreBackup.mockResolvedValue(undefined);
    const { result } = renderRestore();

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });
    expect(result.current.failure).toBe("corrupt");

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(result.current.failure).toBeNull();
  });

  it("keeps the passphrase out of the caches and the console", async () => {
    restoreBackup.mockResolvedValue(undefined);
    const { result, queryClient } = renderRestore();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});

    await act(async () => {
      await result.current.restoreBackup(backupFile(), PASSPHRASE);
    });

    expect(JSON.stringify(queryClient.getQueryCache().getAll())).not.toContain(
      PASSPHRASE,
    );
    expect(
      JSON.stringify(queryClient.getMutationCache().getAll()),
    ).not.toContain(PASSPHRASE);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();

    consoleError.mockRestore();
    consoleWarn.mockRestore();
    consoleLog.mockRestore();
  });
});
