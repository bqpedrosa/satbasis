import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPreferences, resetPreferences } from "@/lib";

const { createBackup, downloadBackup } = vi.hoisted(() => ({
  createBackup: vi.fn(),
  downloadBackup: vi.fn(),
}));

vi.mock("@/lib/backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/backup")>();

  return {
    createBackup,
    downloadBackup,
    InsecureContextError: actual.InsecureContextError,
  };
});

import { InsecureContextError } from "@/lib/backup";
import { useBackupExport } from "./use-backup-export";

beforeEach(() => {
  resetPreferences();
  createBackup.mockReset();
  downloadBackup.mockReset();
});

describe("useBackupExport", () => {
  it("downloads the file and records the last backup time on success", async () => {
    const bytes = new Uint8Array([1, 2, 3]);

    createBackup.mockResolvedValue({
      fileName: "satbasis-backup-2023-11-14.satbasis",
      bytes,
    });

    const { result } = renderHook(() => useBackupExport());

    let exported = false;

    await act(async () => {
      exported = await result.current.exportBackup("passphrase");
    });

    expect(exported).toBe(true);
    expect(downloadBackup).toHaveBeenCalledWith(
      "satbasis-backup-2023-11-14.satbasis",
      bytes,
    );
    expect(getPreferences().lastBackupAt).not.toBeNull();
  });

  it("leaves the last backup time unchanged when the export fails", async () => {
    createBackup.mockRejectedValue(new Error("crypto failure"));

    const { result } = renderHook(() => useBackupExport());

    let exported = true;

    await act(async () => {
      exported = await result.current.exportBackup("passphrase");
    });

    expect(exported).toBe(false);
    expect(result.current.error).toBe(true);
    expect(result.current.failure).toBe("failed");
    expect(downloadBackup).not.toHaveBeenCalled();
    expect(getPreferences().lastBackupAt).toBeNull();
  });

  it("names an insecure WebCrypto context on export", async () => {
    createBackup.mockRejectedValue(new InsecureContextError());

    const { result } = renderHook(() => useBackupExport());

    let exported = true;

    await act(async () => {
      exported = await result.current.exportBackup("passphrase");
    });

    expect(exported).toBe(false);
    expect(result.current.error).toBe(true);
    expect(result.current.failure).toBe("insecure-context");
    expect(downloadBackup).not.toHaveBeenCalled();
    expect(getPreferences().lastBackupAt).toBeNull();
  });

  it("keeps the passphrase out of the query and mutation caches", async () => {
    const passphrase = "correct horse battery staple";
    const queryClient = new QueryClient();

    createBackup.mockResolvedValue({
      fileName: "satbasis-backup-2023-11-14.satbasis",
      bytes: new Uint8Array(),
    });

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useBackupExport(), { wrapper });

    await act(async () => {
      await result.current.exportBackup(passphrase);
    });

    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
