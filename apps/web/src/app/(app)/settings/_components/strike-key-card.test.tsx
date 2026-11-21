import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import { saveStrikeKey } from "@/lib/db";
import messages from "../../../../../messages/en.json";
import { createDeferred } from "../../../../test/create-deferred";
import { createQueryClient } from "../../../../test/query-wrapper";
import { StrikeKeyCard } from "./strike-key-card";

const { forgetStrikeKey } = vi.hoisted(() => ({ forgetStrikeKey: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  forgetStrikeKey,
}));

const SECRET = "fake-strike-key-for-tests";

const renderCard = async () => {
  const queryClient = createQueryClient();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <StrikeKeyCard />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  await screen.findByTestId("settings-strike-key");

  return queryClient;
};

beforeEach(async () => {
  forgetStrikeKey.mockReset();
  await saveStrikeKey("src_strike", SECRET);
});

describe("StrikeKeyCard pending state", () => {
  it("keeps the forget pending until the key invalidation settles", async () => {
    const forget = createDeferred();
    const invalidation = createDeferred();
    forgetStrikeKey.mockReturnValue(forget.promise);

    const queryClient = await renderCard();
    const invalidateQueries = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockReturnValue(invalidation.promise);

    fireEvent.click(screen.getByTestId("settings-strike-key-forget"));
    fireEvent.click(screen.getByTestId("settings-strike-key-confirm"));

    const confirm = screen.getByTestId("settings-strike-key-confirm");

    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute("aria-busy", "true");
    expect(confirm).toHaveTextContent("Forgetting…");
    expect(screen.getByRole("button", { name: "Keep the key" })).toBeDisabled();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByTestId("settings-strike-key-dialog")).toBeVisible();
    expect(forgetStrikeKey).toHaveBeenCalledTimes(1);

    await act(async () => {
      forget.resolve();
    });

    await vi.waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: QUERY_KEYS.strikeKeys.all,
      });
    });

    expect(confirm).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      invalidation.resolve();
    });

    await vi.waitFor(() => {
      expect(
        screen.queryByTestId("settings-strike-key-dialog"),
      ).not.toBeInTheDocument();
    });
  });

  it("reports a failed forget and returns the confirm to its idle label", async () => {
    forgetStrikeKey.mockRejectedValue(new Error("quota exceeded"));

    await renderCard();

    fireEvent.click(screen.getByTestId("settings-strike-key-forget"));
    fireEvent.click(screen.getByTestId("settings-strike-key-confirm"));

    expect(
      await screen.findByTestId("settings-strike-key-error"),
    ).toBeVisible();

    const confirm = screen.getByTestId("settings-strike-key-confirm");

    expect(confirm).toBeEnabled();
    expect(confirm).toHaveTextContent("Forget key");
    expect(
      screen.queryByTestId("settings-strike-key-confirm-spinner"),
    ).toBeNull();
    expect(screen.getByTestId("settings-strike-key-dialog")).toBeVisible();
  });
});
