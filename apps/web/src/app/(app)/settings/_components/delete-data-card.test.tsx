import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
};

beforeEach(() => {
  clearLocalData.mockReset();
});

describe("DeleteDataCard pending state", () => {
  it("keeps the dialog open and the confirm busy while the clear runs", async () => {
    const clear = createDeferred();
    clearLocalData.mockReturnValue(clear.promise);
    renderCard();

    fireEvent.click(screen.getByTestId("settings-delete-open"));
    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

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

    fireEvent.click(screen.getByTestId("settings-delete-open"));
    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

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

    fireEvent.click(screen.getByTestId("settings-delete-open"));
    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

    expect(
      await screen.findByTestId("settings-delete-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(screen.getByTestId("settings-delete-dialog")).toBeVisible();
  });

  it("closes the dialog and clears the failure once the deletion succeeds", async () => {
    clearLocalData.mockRejectedValueOnce(new Error("quota exceeded"));
    clearLocalData.mockResolvedValue(undefined);
    renderCard();

    fireEvent.click(screen.getByTestId("settings-delete-open"));
    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

    await screen.findByTestId("settings-delete-error");

    fireEvent.click(screen.getByTestId("settings-delete-confirm"));

    await vi.waitFor(() => {
      expect(
        screen.queryByTestId("settings-delete-dialog"),
      ).not.toBeInTheDocument();
    });
  });
});
