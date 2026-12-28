import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPreferences, setLastBackupAt } from "@/lib";

const { createBackupSeam, restoreSeam } = vi.hoisted(() => ({
  createBackupSeam: vi.fn(),
  restoreSeam: vi.fn(),
}));

vi.mock("@/lib/backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/backup")>();

  return {
    ...actual,
    createBackup: createBackupSeam,
    restoreBackup: restoreSeam,
  };
});

import { InsecureContextError, RestoreError } from "@/lib/backup";
import messages from "../../../../../messages/en.json";
import { createQueryClient } from "../../../../test/query-wrapper";
import { BackupCard } from "./backup-card";

const PASSPHRASE = "correct horse battery staple";

const renderCard = () => {
  const queryClient = createQueryClient();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <BackupCard />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

const openRestore = () => {
  fireEvent.click(screen.getByTestId("backup-restore"));
};

const chooseFile = (name = "backup.satbasis") => {
  const file = new File([new Uint8Array([1, 2, 3])], name);

  fireEvent.change(screen.getByLabelText("Backup file"), {
    target: { files: [file] },
  });

  return file;
};

const fillPassphrase = () => {
  fireEvent.change(screen.getByTestId("backup-restore-passphrase"), {
    target: { value: PASSPHRASE },
  });
};

const openExport = () => {
  fireEvent.click(screen.getByTestId("backup-export"));
};

const fillExport = () => {
  fireEvent.change(screen.getByTestId("backup-passphrase"), {
    target: { value: PASSPHRASE },
  });
  fireEvent.change(screen.getByTestId("backup-passphrase-confirm"), {
    target: { value: PASSPHRASE },
  });
};

beforeEach(() => {
  resetPreferences();
  createBackupSeam.mockReset();
  restoreSeam.mockReset();
});

describe("BackupCard restore", () => {
  it("opens a dialog with a labelled file field and a passphrase field", () => {
    renderCard();
    openRestore();

    const dialog = screen.getByTestId("backup-restore-dialog");
    const file = screen.getByLabelText("Backup file");

    expect(dialog).toBeVisible();
    expect(file).toHaveAttribute("type", "file");
    expect(file).toHaveAttribute("accept", ".satbasis,.zksats");
    expect(file).toBeEnabled();

    file.focus();
    expect(file).toHaveFocus();

    expect(screen.getByTestId("backup-restore-passphrase")).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("states what a restore replaces, which passphrase it needs and the safety export", () => {
    renderCard();
    openRestore();

    expect(screen.getByTestId("backup-restore-dialog")).toHaveTextContent(
      "replaces everything saved in this browser",
    );
    expect(screen.getByTestId("backup-restore-dialog")).toHaveTextContent(
      "the passphrase the file was exported with",
    );
    expect(screen.getByTestId("backup-restore-dialog")).toHaveTextContent(
      "Your current data is exported to a new .satbasis file first",
    );
    expect(screen.getByTestId("backup-restore-dialog")).toHaveTextContent(
      "Legacy .zksats files still restore",
    );
    expect(screen.getByTestId("backup-restore-notice")).toHaveTextContent(
      "same passphrase opens both files",
    );
  });

  it("keeps submit disabled until a file and a passphrase are chosen", () => {
    renderCard();
    openRestore();

    expect(screen.getByTestId("backup-restore-submit")).toBeDisabled();

    chooseFile();
    expect(screen.getByTestId("backup-restore-submit")).toBeDisabled();

    fillPassphrase();
    expect(screen.getByTestId("backup-restore-submit")).toBeEnabled();
  });

  it("restores the chosen file and closes the dialog", async () => {
    restoreSeam.mockResolvedValue(undefined);
    renderCard();
    openRestore();

    chooseFile();

    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    await waitFor(() => {
      expect(screen.queryByTestId("backup-restore-dialog")).toBeNull();
    });
    expect(restoreSeam).toHaveBeenCalledWith(
      new Uint8Array([1, 2, 3]),
      PASSPHRASE,
    );
    expect(document.body.textContent).not.toContain(PASSPHRASE);
  });

  it("restores a legacy .zksats file through the same seam", async () => {
    restoreSeam.mockResolvedValue(undefined);
    renderCard();
    openRestore();

    chooseFile("legacy.zksats");
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    await waitFor(() => {
      expect(screen.queryByTestId("backup-restore-dialog")).toBeNull();
    });
    expect(restoreSeam).toHaveBeenCalledWith(
      new Uint8Array([1, 2, 3]),
      PASSPHRASE,
    );
  });

  it("keeps the dialog open and names a corrupt file", async () => {
    restoreSeam.mockRejectedValue(new RestoreError("corrupt"));
    renderCard();
    openRestore();

    chooseFile();
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    const alert = await screen.findByTestId("backup-restore-error");

    expect(alert).toHaveTextContent("not a valid satbasis backup");
    expect(screen.getByTestId("backup-restore-dialog")).toBeVisible();
    expect(document.body.textContent).not.toContain(PASSPHRASE);
  });

  it("names an unreadable file rather than a corrupt one", async () => {
    restoreSeam.mockRejectedValue(new RestoreError("unreadable"));
    renderCard();
    openRestore();

    chooseFile();
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    expect(await screen.findByTestId("backup-restore-error")).toHaveTextContent(
      "did not open the file",
    );
  });

  it("names a newer format version separately", async () => {
    restoreSeam.mockRejectedValue(new RestoreError("unsupported-version"));
    renderCard();
    openRestore();

    chooseFile();
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    expect(await screen.findByTestId("backup-restore-error")).toHaveTextContent(
      "newer version of satbasis",
    );
  });

  it("names the HTTPS requirement on restore in an insecure context", async () => {
    restoreSeam.mockRejectedValue(new RestoreError("insecure-context"));
    renderCard();
    openRestore();

    chooseFile();
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    const alert = await screen.findByTestId("backup-restore-error");

    expect(alert).toHaveTextContent("HTTPS or localhost");
    expect(alert).toHaveTextContent("Nothing was changed");
    expect(alert).not.toHaveTextContent("did not open the file");
    expect(document.body.textContent).not.toContain(PASSPHRASE);
  });

  it("names a store write failure as a failed restore", async () => {
    restoreSeam.mockRejectedValue(new Error("quota exceeded"));
    renderCard();
    openRestore();

    chooseFile();
    fillPassphrase();
    fireEvent.click(screen.getByTestId("backup-restore-submit"));

    expect(await screen.findByTestId("backup-restore-error")).toHaveTextContent(
      "could not be restored",
    );
    expect(screen.getByTestId("backup-restore-dialog")).toBeVisible();
  });

  it("shows how long ago the last backup was made", () => {
    setLastBackupAt(Date.now() - 5 * 86_400_000);

    renderCard();

    expect(screen.getByTestId("backup-last")).toHaveTextContent("5 days ago");
  });

  it("states that browser storage is not encrypted while the file is", () => {
    renderCard();

    expect(screen.getByTestId("backup-not-encrypted")).toHaveTextContent(
      "not encrypted",
    );
  });

  it("closes without restoring when cancelled", () => {
    renderCard();
    openRestore();

    fireEvent.click(screen.getByTestId("backup-restore-cancel"));

    expect(screen.queryByTestId("backup-restore-dialog")).toBeNull();
    expect(restoreSeam).not.toHaveBeenCalled();
  });
});

describe("BackupCard export", () => {
  it("names the HTTPS requirement on export in an insecure context", async () => {
    createBackupSeam.mockRejectedValue(new InsecureContextError());
    renderCard();
    openExport();
    fillExport();
    fireEvent.click(screen.getByTestId("backup-export-submit"));

    const alert = await screen.findByTestId("backup-error");

    expect(alert).toHaveTextContent("HTTPS or localhost");
    expect(alert).not.toHaveTextContent("could not be written");
    expect(screen.getByTestId("backup-export-dialog")).toBeVisible();
    expect(document.body.textContent).not.toContain(PASSPHRASE);
  });

  it("replaces the insecure-context error on retry and clears it on close", async () => {
    createBackupSeam.mockRejectedValue(new InsecureContextError());
    renderCard();
    openExport();
    fillExport();
    fireEvent.click(screen.getByTestId("backup-export-submit"));

    expect(await screen.findByTestId("backup-error")).toHaveTextContent(
      "HTTPS or localhost",
    );

    createBackupSeam.mockRejectedValue(new Error("quota exceeded"));
    fireEvent.click(screen.getByTestId("backup-export-submit"));

    expect(await screen.findByTestId("backup-error")).toHaveTextContent(
      "could not be written",
    );

    fireEvent.click(screen.getByTestId("backup-export-cancel"));
    openExport();

    expect(screen.queryByTestId("backup-error")).toBeNull();
  });
});
