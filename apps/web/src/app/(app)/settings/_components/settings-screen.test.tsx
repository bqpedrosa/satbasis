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

const expectBefore = (first: HTMLElement, second: HTMLElement) => {
  expect(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
};

describe("SettingsScreen", () => {
  it("renders every settings section in order with the advanced cards collapsed", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");
    renderScreen();

    await screen.findByTestId("settings-strike-key");

    const preferences = screen.getByTestId("settings-preferences");
    const backup = screen.getByTestId("settings-backup");
    const strikeKey = screen.getByTestId("settings-strike-key");
    const privacy = screen.getByTestId("settings-privacy");
    const deleteAll = screen.getByTestId("settings-delete");
    const disclosure = screen.getByTestId("settings-advanced-disclosure");

    expectBefore(preferences, backup);
    expectBefore(backup, strikeKey);
    expectBefore(strikeKey, privacy);
    expectBefore(privacy, deleteAll);
    expectBefore(deleteAll, disclosure);

    expect(screen.getByTestId("settings-deployment")).not.toBeVisible();
    expect(screen.getByTestId("settings-deleted-entries")).not.toBeVisible();
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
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

  it("renders the privacy card statement and the legal disclaimer once", () => {
    renderScreen();

    const card = screen.getByTestId("settings-privacy");

    expect(card).toHaveTextContent("Your data & privacy");
    expect(card).toHaveTextContent(
      "What leaves this device and what stays on it.",
    );
    expect(screen.getByTestId("settings-privacy-statement")).toHaveTextContent(
      "satbasis talks only to the relay at this address: it can see which addresses you query and nothing else, and only individual addresses are ever queried. The connected exchange is called directly from this browser with your own read-only key, and CSV statements are parsed on this device. Your wallet descriptor leaves it only inside the encrypted backup you export, and a stored exchange key leaves it only in that backup and in direct requests to the exchange that issued it.",
    );
    expect(screen.getAllByTestId("settings-privacy-legal")).toHaveLength(1);
    expect(screen.getByTestId("settings-privacy-legal")).toHaveTextContent(
      "satbasis is a local-first portfolio and cost-basis tracker. Figures are estimates for information only — not financial, tax, or legal advice. Verify calculations against your records and consult a qualified tax professional.",
    );
    expect(screen.queryByTestId("settings-trust")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("settings-trust-storage"),
    ).not.toBeInTheDocument();
    expect("trust" in messages.Settings).toBe(false);
    expect("disclaimer" in messages.Shell).toBe(false);
  });

  it("trims the Preferences help copy and removes the Theme help line", () => {
    renderScreen();

    expect(screen.getByTestId("settings-preferences")).toHaveTextContent(
      "Stored in this browser only.",
    );
    expect(
      screen.getByText(
        "Used by the price card and chart; the portfolio stays in the ledger's currency.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("English is the only language available."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Choose how the interface looks."),
    ).not.toBeInTheDocument();
    expect("themeHelp" in messages.Settings.preferences).toBe(false);
  });

  it("reduces the Backup caveat to one sentence", () => {
    renderScreen();

    const caveat = screen.getByTestId("backup-not-encrypted");

    expect(caveat).toHaveTextContent(
      "Data in this browser is not encrypted, and the browser may clear it; the file you export is what keeps your ledger.",
    );
    expect(caveat).not.toHaveTextContent(
      "The data in this browser is not encrypted",
    );
  });

  it("opens the Advanced disclosure to reveal Deployment and Deleted entries unchanged", async () => {
    renderScreen();

    const disclosure = screen.getByTestId("settings-advanced-disclosure");
    const region = screen.getByTestId("settings-advanced-disclosure-region");

    expect(disclosure).toHaveAccessibleName("Advanced / technical details");
    expect(disclosure).toHaveClass("min-h-11");
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(region).toHaveAttribute("hidden");
    expect(screen.getByTestId("settings-deployment")).not.toBeVisible();
    expect(screen.getByTestId("settings-deleted-entries")).not.toBeVisible();

    fireEvent.click(disclosure);

    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(region).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("settings-deployment")).toBeVisible();
    expect(screen.getByTestId("settings-deleted-entries")).toBeVisible();
    expect(screen.getByTestId("settings-deployment")).toHaveTextContent(
      "/api on this origin",
    );
    expect(
      await screen.findByTestId("settings-deleted-entries-empty"),
    ).toHaveTextContent("No deleted entries.");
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
