import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import {
  getPreferences,
  QUERY_KEYS,
  registerLocalDataClearer,
  resetPreferences,
} from "@/lib";
import { readStrikeKey, saveStrikeKey, sourceRepository } from "@/lib/db";
import { db } from "@/lib/db/client";
import { addSource, listSources } from "@/lib/sources-store";
import { resetSourceStore } from "@/mocks/source-store";
import messages from "../../../../../messages/en.json";
import { SettingsScreen } from "./settings-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <ThemeProvider>
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <SettingsScreen />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </ThemeProvider>,
  );

  return queryClient;
};

let unregisterSourceClearer: () => void = () => {};

beforeEach(() => {
  unregisterSourceClearer = registerLocalDataClearer(
    "sources",
    sourceRepository.clear,
  );
});

afterEach(async () => {
  unregisterSourceClearer();
  await resetSourceStore();
  resetPreferences();
  vi.restoreAllMocks();
});

describe("SettingsScreen", () => {
  it("renders every settings section", () => {
    renderScreen();

    expect(screen.getByTestId("settings-preferences")).toBeInTheDocument();
    expect(screen.getByTestId("settings-deployment")).toBeInTheDocument();
    expect(screen.getByTestId("settings-backup")).toBeInTheDocument();
    expect(screen.getByTestId("settings-trust")).toBeInTheDocument();
    expect(screen.getByTestId("settings-deleted-entries")).toBeInTheDocument();
    expect(screen.getByTestId("settings-delete")).toBeInTheDocument();
  });

  it("renders the static deployment copy for the same-origin relay and upstream defaults", () => {
    renderScreen();

    const card = screen.getByTestId("settings-deployment");

    expect(card).toHaveTextContent("Relay endpoint");
    expect(card).toHaveTextContent("/api on this origin");
    expect(card).toHaveTextContent("Node endpoint");
    expect(card).toHaveTextContent(
      "mempool.space unless CHAIN_UPSTREAM_BASE_URL is set",
    );
    expect(card).toHaveTextContent("Price provider");
    expect(card).toHaveTextContent(
      "mempool.space unless PRICE_PROVIDER_BASE_URL is set",
    );
    expect(card).toHaveTextContent("FX provider");
    expect(card).toHaveTextContent(
      "Frankfurter unless FX_PROVIDER_BASE_URL is set",
    );
    expect(card).not.toHaveTextContent("Configured by the relay");
  });

  it("renders one trust statement about this instance and no deployment mode columns", () => {
    renderScreen();

    const instance = screen.getByTestId("settings-trust-instance");

    expect(instance).toHaveTextContent(
      "satbasis talks only to the relay at this address.",
    );
    expect(instance).toHaveTextContent(
      /whoever runs the relay at this address/i,
    );
    expect(instance).toHaveTextContent(/nothing else/i);
    expect(instance).toHaveTextContent(
      /the connected exchange is called directly from this browser with your own read-only key/i,
    );
    expect(instance).toHaveTextContent(
      /CSV statements are parsed on this device/i,
    );
    expect(screen.getByTestId("settings-trust")).not.toHaveTextContent(
      /Strike/i,
    );
    expect(
      screen.queryByTestId("settings-trust-self-hosted"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("settings-trust-hosted"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-trust-storage")).toHaveTextContent(
      "Data in this browser is not encrypted",
    );
    expect(screen.getByTestId("settings-trust-eviction")).toHaveTextContent(
      "may clear this storage",
    );
  });

  it("says the descriptor and the exchange key leave only in the exported backup and direct requests to the issuing exchange", () => {
    renderScreen();

    const shared = screen.getByTestId("settings-trust-shared");

    expect(shared).toHaveTextContent(
      "your wallet descriptor leaves this device only inside the passphrase-encrypted .satbasis file you export",
    );
    expect(shared).toHaveTextContent(
      "only individual addresses are ever queried",
    );
    expect(shared).not.toHaveTextContent("both modes");
    expect(shared).not.toHaveTextContent("never transmitted");
    expect(shared).not.toHaveTextContent("never leaves this device");
    expect(shared).toHaveTextContent(
      "A stored exchange key leaves this device only inside the encrypted backup file you export",
    );
    expect(shared).toHaveTextContent(
      "in direct requests to the exchange that issued it",
    );
    expect(shared).not.toHaveTextContent(/Strike/i);
  });

  it("surfaces a storage failure when the currency cannot be written", async () => {
    renderScreen();

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    fireEvent.click(screen.getByTestId("settings-currency"));
    const euro = await screen.findByRole("option", { name: "Euro (EUR)" });

    fireEvent.pointerDown(euro, { pointerType: "mouse", button: 0 });
    fireEvent.click(euro);

    expect(
      await screen.findByTestId("settings-currency-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
  });

  it("surfaces a storage failure when the key cannot be forgotten", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");
    renderScreen();

    await screen.findByTestId("settings-strike-key");

    vi.spyOn(db["strike-keys"], "delete").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    fireEvent.click(screen.getByTestId("settings-strike-key-forget"));
    fireEvent.click(screen.getByTestId("settings-strike-key-confirm"));

    expect(
      await screen.findByTestId("settings-strike-key-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(await readStrikeKey("src_strike")).toBe("fake-strike-key-for-tests");
    expect(screen.getByTestId("settings-strike-key-dialog")).toBeVisible();
  });

  it("reports that no backup exists yet", () => {
    renderScreen();

    expect(screen.getByTestId("backup-last")).toHaveTextContent("Never");
  });

  it("wires the export flow and opens the restore dialog", () => {
    renderScreen();

    fireEvent.click(screen.getByTestId("backup-export"));

    expect(screen.getByTestId("backup-export-dialog")).toHaveTextContent(
      "Export backup",
    );
    expect(
      screen.queryByTestId("backup-restore-dialog"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/pin/i)).toBeNull();

    fireEvent.change(screen.getByTestId("backup-passphrase"), {
      target: { value: "first" },
    });
    fireEvent.change(screen.getByTestId("backup-passphrase-confirm"), {
      target: { value: "second" },
    });

    expect(screen.getByTestId("backup-mismatch")).toHaveTextContent(
      "The passphrases do not match.",
    );
    expect(screen.getByTestId("backup-export-submit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("backup-export-cancel"));
    fireEvent.click(screen.getByTestId("backup-restore"));

    expect(screen.getByTestId("backup-restore-dialog")).toHaveTextContent(
      "Restore from backup",
    );
  });

  it("no longer defers the backup format in its copy", () => {
    renderScreen();

    expect(
      Object.keys(messages.Settings.backup).filter((key) =>
        key.startsWith("notWired"),
      ),
    ).toEqual([]);
    expect(messages.Settings.backup.restoreDescription).toContain(
      "replaces everything saved in this browser",
    );
  });

  it("keeps the data until the delete is confirmed", async () => {
    await addSource({ kind: "wallet", label: "Ledger" });
    renderScreen();

    fireEvent.click(screen.getByTestId("settings-delete-open"));

    expect(screen.getByTestId("settings-delete-dialog")).toBeInTheDocument();
    expect(await listSources()).toHaveLength(4);
  });

  it("deletes every local record once confirmed", async () => {
    await addSource({ kind: "wallet", label: "Ledger" });
    renderScreen();

    fireEvent.click(screen.getByTestId("settings-delete-open"));
    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

    await waitFor(async () => {
      expect(await listSources()).toEqual([]);
    });
    expect(getPreferences()).toEqual({ currency: "USD", lastBackupAt: null });
  });

  it("hides the key card when a Strike account holds no key", async () => {
    const queryClient = renderScreen();

    await waitFor(() => {
      expect(queryClient.getQueryState(QUERY_KEYS.strikeKeys.all)?.status).toBe(
        "success",
      );
    });
    expect(
      (await listSources()).some((source) => source.kind === "strike"),
    ).toBe(true);
    expect(screen.queryByTestId("settings-strike-key")).not.toBeInTheDocument();
  });

  it("forgets the stored key from settings without removing the source", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");
    renderScreen();

    expect(
      await screen.findByTestId("settings-strike-key"),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByTestId("settings-strike-key-forget"));
    fireEvent.click(screen.getByTestId("settings-strike-key-confirm"));

    await waitFor(async () => {
      expect(await readStrikeKey("src_strike")).toBeNull();
    });
    await waitFor(() => {
      expect(
        screen.queryByTestId("settings-strike-key"),
      ).not.toBeInTheDocument();
    });
    expect((await listSources()).map((source) => source.id)).toContain(
      "src_strike",
    );
  });
});
