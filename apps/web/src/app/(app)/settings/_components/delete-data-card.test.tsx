import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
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
