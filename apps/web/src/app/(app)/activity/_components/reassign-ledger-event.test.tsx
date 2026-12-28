import type { Source } from "@satbasis/core";
import { makeDemoSource, makeDemoSources } from "@satbasis/core/fixtures";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { ReassignLedgerEvent } from "./reassign-ledger-event";

const renderPanel = ({
  sources = makeDemoSources() as readonly Source[],
  currentSourceId = "src_strike",
  isPending = false,
  isError = false,
} = {}) => {
  const onConfirm = vi.fn();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ReassignLedgerEvent
        sources={sources}
        currentSourceId={currentSourceId}
        onConfirm={onConfirm}
        isPending={isPending}
        isError={isError}
      />
    </NextIntlClientProvider>,
  );

  return { onConfirm };
};

describe("ReassignLedgerEvent", () => {
  it("offers the stored accounts other than the entry's own", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId("activity-reassign-select"));

    expect(
      await screen.findByRole("option", { name: "Cold storage" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Strike" })).toBeNull();
  });

  it("writes nothing until an account is chosen", () => {
    const { onConfirm } = renderPanel();

    expect(screen.getByTestId("activity-reassign-confirm")).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("moves the entry to the chosen stored account", async () => {
    const { onConfirm } = renderPanel();

    fireEvent.click(screen.getByTestId("activity-reassign-select"));
    fireEvent.click(
      await screen.findByRole("option", { name: "Cold storage" }),
    );
    fireEvent.click(screen.getByTestId("activity-reassign-confirm"));

    expect(onConfirm).toHaveBeenCalledWith("src_cold");
  });

  it("names the absence when no other account is stored", () => {
    renderPanel({ sources: [makeDemoSource()] });

    expect(
      screen.getByTestId("activity-reassign-no-targets"),
    ).toHaveTextContent(
      "No other account is stored. Add another account first.",
    );
    expect(
      screen.queryByTestId("activity-reassign-select"),
    ).not.toBeInTheDocument();
  });

  it("surfaces a failed write at the confirm control", () => {
    renderPanel({ isError: true });

    expect(screen.getByTestId("activity-reassign-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
  });
});
