import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sourceRepository, strikeKeyRepository } from "@/lib/db";
import { resetSourceStore } from "@/mocks/source-store";
import messages from "../../../../../messages/en.json";
import { clearSources } from "../../../../lib/sources-store";
import { SourcesScreen } from "./sources-screen";

const failing = vi.hoisted(() => ({ current: false }));

vi.mock("@/lib/sources-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sources-store")>();

  return {
    ...actual,
    listSources: () => {
      if (failing.current) {
        return Promise.reject(new Error("SOURCES_UNAVAILABLE"));
      }

      return actual.listSources();
    },
  };
});

const DAY_MS = 86_400_000;

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <SourcesScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

const waitForRows = (count: number) =>
  waitFor(() => {
    expect(screen.getAllByTestId("source-row")).toHaveLength(count);
  });

beforeEach(async () => {
  failing.current = false;
  await resetSourceStore();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SourcesScreen", () => {
  it("lists every source", async () => {
    renderScreen();

    await waitForRows(3);
    expect(screen.getByText("Strike")).toBeInTheDocument();
    expect(screen.getByText("Cold storage")).toBeInTheDocument();
    expect(screen.queryByText("Strike CSV export")).not.toBeInTheDocument();
  });

  it("explains a failed load and recovers when retried", async () => {
    failing.current = true;
    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("sources-error")).toHaveTextContent(
        "Couldn't load your sources.",
      );
    });

    failing.current = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitForRows(3);
  });

  it("states how old a wallet's reading is without scanning it", async () => {
    await clearSources();
    const now = Date.now();

    await sourceRepository.upsertSources([
      {
        id: "src_old",
        kind: "wallet",
        label: "Old wallet",
        status: "active",
        lastSyncedAt: now - 7 * DAY_MS,
        lastError: null,
        createdAt: now - 30 * DAY_MS,
        updatedAt: now - 7 * DAY_MS,
      },
    ]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    renderScreen();

    await waitForRows(1);
    expect(screen.getByText("7 days ago")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("invites a first source when there are none", async () => {
    await clearSources();

    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("sources-empty")).toHaveTextContent(
        "No sources yet.",
      );
    });
  });

  it("opens the add flow with the intake vocabulary", async () => {
    renderScreen();

    await waitForRows(3);
    fireEvent.click(screen.getByTestId("sources-add"));

    expect(await screen.findByTestId("add-source-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("add-source-intake")).toHaveTextContent(
      "Strike API key",
    );
    expect(
      screen.getByTestId("add-source-intake-description"),
    ).toHaveTextContent("Add a read-only key to a Strike account.");
    expect(screen.getByTestId("strike-key-input")).toBeInTheDocument();
  });

  it("refuses to remove an account that owns ledger entries", async () => {
    renderScreen();

    await waitForRows(3);
    fireEvent.click(screen.getByRole("button", { name: /^Remove Strike$/ }));

    expect(
      await screen.findByText(/The ledger keeps them, with your notes/),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep source" }));

    expect(
      screen.queryByTestId("remove-source-dialog"),
    ).not.toBeInTheDocument();
    await waitForRows(3);
  });

  it("removes a source that owns no entries once confirmed", async () => {
    renderScreen();

    await waitForRows(3);
    fireEvent.click(screen.getByRole("button", { name: /^Remove Passport$/ }));

    expect(
      await screen.findByText(/holds no ledger entries/),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-revoke"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    await waitForRows(2);
    expect(screen.queryByText("Passport")).not.toBeInTheDocument();
  });

  it("surfaces a storage failure when the removal cannot be written", async () => {
    const forgetKey = vi
      .spyOn(strikeKeyRepository, "forgetStrikeKey")
      .mockRejectedValueOnce(new Error("quota exceeded"));
    renderScreen();

    await waitForRows(3);
    fireEvent.click(screen.getByRole("button", { name: /^Remove Passport$/ }));
    await screen.findByText(/holds no ledger entries/);

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    expect(
      await screen.findByTestId("remove-source-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(
      screen.queryByTestId("remove-source-partial-error"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("remove-source-dialog")).toBeVisible();
    expect(screen.getByText("Passport")).toBeInTheDocument();
    forgetKey.mockRestore();
  });

  it("names what the removal already forgot when a later step fails", async () => {
    vi.spyOn(sourceRepository, "removeSource").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    renderScreen();

    await waitForRows(3);
    fireEvent.click(screen.getByRole("button", { name: /^Remove Passport$/ }));
    await screen.findByText(/holds no ledger entries/);

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    const alert = await screen.findByTestId("remove-source-partial-error");

    expect(alert).toHaveTextContent(messages.Sources.removeForgotten.strikeKey);
    expect(alert).toHaveTextContent(
      messages.Sources.removeForgotten.sessionStrikeKey,
    );
    expect(alert).toHaveTextContent(
      messages.Sources.removeForgotten.statements,
    );
    expect(alert).toHaveTextContent(
      messages.Sources.removeForgotten.reconciliation,
    );
    expect(alert).toHaveTextContent(
      messages.Sources.removeForgotten.chainState,
    );
    expect(
      screen.queryByTestId("remove-source-write-error"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("remove-source-dialog")).toBeVisible();
    expect(screen.getByText("Passport")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    await waitForRows(2);
    expect(screen.queryByText("Passport")).not.toBeInTheDocument();
  });
});
