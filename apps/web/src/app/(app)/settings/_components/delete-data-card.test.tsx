import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalDataClearError, QUERY_KEYS } from "@/lib";
import messages from "../../../../../messages/en.json";
import { createDeferred } from "../../../../test/create-deferred";
import { createQueryClient } from "../../../../test/query-wrapper";
import { DeleteDataCard } from "./delete-data-card";

const { clearLocalData } = vi.hoisted(() => ({ clearLocalData: vi.fn() }));

vi.mock("@/lib", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib")>()),
  clearLocalData,
}));

const renderCard = () => {
  const queryClient = createQueryClient();

  render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <DeleteDataCard />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </ThemeProvider>,
  );

  return queryClient;
};

const openAndConfirm = () => {
  fireEvent.click(screen.getByTestId("settings-delete-open"));
  fireEvent.click(screen.getByTestId("settings-delete-confirm"));
};

beforeEach(() => {
  clearLocalData.mockReset();
});

describe("DeleteDataCard pending state", () => {
  it("keeps the dialog open and the confirm busy while the clear runs", async () => {
    const clear = createDeferred();
    clearLocalData.mockReturnValue(clear.promise);
    renderCard();

    openAndConfirm();

    const confirm = screen.getByTestId("settings-delete-confirm");

    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute("aria-busy", "true");
    expect(confirm).toHaveTextContent("Deleting…");
    expect(
      screen.getByTestId("settings-delete-confirm-spinner"),
    ).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Keep my data" })).toBeDisabled();

    fireEvent.click(confirm);

    expect(clearLocalData).toHaveBeenCalledTimes(1);

    await act(async () => {
      clear.resolve();
    });

    await vi.waitFor(() => {
      expect(
        screen.queryByTestId("settings-delete-dialog"),
      ).not.toBeInTheDocument();
    });
    expect(clearLocalData).toHaveBeenCalledTimes(1);
  });

  it("refuses Escape while the clear runs and dismisses once it settles", async () => {
    const clear = createDeferred();
    clearLocalData.mockReturnValue(clear.promise);
    renderCard();

    openAndConfirm();

    expect(screen.getByTestId("settings-delete-confirm")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByTestId("settings-delete-dialog")).toBeVisible();

    await act(async () => {
      clear.reject(new Error("quota exceeded"));
    });

    expect(await screen.findByTestId("settings-delete-error")).toBeVisible();
    expect(screen.getByTestId("settings-delete-confirm")).toHaveTextContent(
      "Delete everything",
    );
    expect(screen.getByTestId("settings-delete-confirm")).toBeEnabled();

    fireEvent.keyDown(document, { key: "Escape" });

    await vi.waitFor(() => {
      expect(
        screen.queryByTestId("settings-delete-dialog"),
      ).not.toBeInTheDocument();
    });
  });
});

describe("DeleteDataCard storage write failures", () => {
  it("surfaces the failure and keeps the dialog open", async () => {
    clearLocalData.mockRejectedValue(new Error("quota exceeded"));
    renderCard();

    openAndConfirm();

    expect(
      await screen.findByTestId("settings-delete-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(screen.getByTestId("settings-delete-dialog")).toBeVisible();
    expect(
      screen.queryByTestId("settings-delete-partial"),
    ).not.toBeInTheDocument();
  });

  it("closes the dialog and clears the failure once the deletion succeeds", async () => {
    clearLocalData.mockRejectedValueOnce(new Error("quota exceeded"));
    clearLocalData.mockResolvedValue(undefined);
    renderCard();

    openAndConfirm();

    await screen.findByTestId("settings-delete-error");

    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

    await vi.waitFor(() => {
      expect(
        screen.queryByTestId("settings-delete-dialog"),
      ).not.toBeInTheDocument();
    });
  });
});

describe("DeleteDataCard partial clears", () => {
  it("names the parts it removed when the clear refuses part-way", async () => {
    clearLocalData.mockRejectedValue(
      new LocalDataClearError(["preferences", "locale", "ledger"]),
    );
    renderCard();

    openAndConfirm();

    const alert = await screen.findByTestId("settings-delete-partial");

    expect(alert).toHaveTextContent(
      "Removed your currency and backup-age preferences, your language cookie, and the ledger, but the rest could not be removed. Try again to finish deleting everything.",
    );
    expect(alert).not.toHaveTextContent(messages.Errors.storageWrite);
    expect(alert).not.toHaveTextContent(
      messages.Settings.danger.removed.strikeKeys,
    );
    expect(
      screen.queryByTestId("settings-delete-error"),
    ).not.toBeInTheDocument();
  });

  it("names the deposits part when the clear refuses after it ran", async () => {
    clearLocalData.mockRejectedValue(
      new LocalDataClearError(["preferences", "locale", "ledger", "deposits"]),
    );
    renderCard();

    openAndConfirm();

    const alert = await screen.findByTestId("settings-delete-partial");

    expect(alert).toHaveTextContent(messages.Settings.danger.removed.deposits);
  });

  it("names the statement records part and drops their query when the clear ran it", async () => {
    clearLocalData.mockRejectedValue(
      new LocalDataClearError([
        "preferences",
        "locale",
        "ledger",
        "deposits",
        "sources",
        "statements",
      ]),
    );
    const queryClient = renderCard();

    queryClient.setQueryData(QUERY_KEYS.statements.all, []);
    queryClient.setQueryData(QUERY_KEYS.strikeKeys.all, ["src_strike"]);

    openAndConfirm();

    const alert = await screen.findByTestId("settings-delete-partial");

    expect(alert).toHaveTextContent(
      messages.Settings.danger.removed.statements,
    );
    expect(queryClient.getQueryData(QUERY_KEYS.statements.all)).toBeUndefined();
    expect(queryClient.getQueryData(QUERY_KEYS.strikeKeys.all)).toEqual([
      "src_strike",
    ]);
  });

  it("renders the shared storage message when the clear removed nothing", async () => {
    clearLocalData.mockRejectedValue(new LocalDataClearError([]));
    renderCard();

    openAndConfirm();

    const error = await screen.findByTestId("settings-delete-error");

    expect(error).toHaveTextContent(messages.Errors.storageWrite);
    expect(
      screen.queryByTestId("settings-delete-partial"),
    ).not.toBeInTheDocument();
  });

  it("keeps the dialog open and the confirm idle after a partial refusal", async () => {
    const clear = createDeferred();
    clearLocalData.mockReturnValue(clear.promise);
    renderCard();

    openAndConfirm();

    expect(screen.getByTestId("settings-delete-confirm")).toBeDisabled();

    await act(async () => {
      clear.reject(new LocalDataClearError(["preferences", "locale"]));
    });

    expect(await screen.findByTestId("settings-delete-partial")).toBeVisible();
    expect(screen.getByTestId("settings-delete-dialog")).toBeVisible();
    expect(screen.getByTestId("settings-delete-confirm")).toHaveTextContent(
      messages.Settings.danger.confirmAction,
    );
    expect(screen.getByTestId("settings-delete-confirm")).toBeEnabled();
  });
});

describe("DeleteDataCard query cache after a refused clear", () => {
  it("drops the cache of the stores a refused clear emptied", async () => {
    clearLocalData.mockRejectedValue(
      new LocalDataClearError(["preferences", "locale", "ledger"]),
    );
    const queryClient = renderCard();

    queryClient.setQueryData(QUERY_KEYS.ledger.allEvents, ["event"]);
    queryClient.setQueryData(QUERY_KEYS.strikeKeys.all, ["src_strike"]);

    openAndConfirm();

    await screen.findByTestId("settings-delete-partial");

    expect(
      queryClient.getQueryData(QUERY_KEYS.ledger.allEvents),
    ).toBeUndefined();
    expect(queryClient.getQueryData(QUERY_KEYS.strikeKeys.all)).toEqual([
      "src_strike",
    ]);
  });

  it("leaves the cache alone when the clear removed nothing", async () => {
    clearLocalData.mockRejectedValue(new LocalDataClearError([]));
    const queryClient = renderCard();

    queryClient.setQueryData(QUERY_KEYS.ledger.allEvents, ["event"]);
    queryClient.setQueryData(QUERY_KEYS.strikeKeys.all, ["src_strike"]);

    openAndConfirm();

    await screen.findByTestId("settings-delete-error");

    expect(queryClient.getQueryData(QUERY_KEYS.ledger.allEvents)).toEqual([
      "event",
    ]);
    expect(queryClient.getQueryData(QUERY_KEYS.strikeKeys.all)).toEqual([
      "src_strike",
    ]);
  });
});
