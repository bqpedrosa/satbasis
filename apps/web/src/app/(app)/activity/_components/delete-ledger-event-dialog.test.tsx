import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { DeleteLedgerEventDialog } from "./delete-ledger-event-dialog";

const renderDialog = (
  state: { isError?: boolean; isPending?: boolean } = {},
) => {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DeleteLedgerEventDialog
        onConfirm={onConfirm}
        onOpenChange={onOpenChange}
        isPending={state.isPending ?? false}
        isError={state.isError ?? false}
      />
    </NextIntlClientProvider>,
  );

  return { onConfirm, onOpenChange };
};

describe("DeleteLedgerEventDialog", () => {
  it("names the entry and what the deletion leaves alone", () => {
    renderDialog();

    expect(screen.getByTestId("activity-delete-dialog")).toHaveTextContent(
      "Delete this entry?",
    );
    expect(screen.getByTestId("activity-delete-dialog")).toHaveTextContent(
      "The other entries and accounts are untouched.",
    );
    expect(screen.getByTestId("activity-delete-dialog")).not.toHaveTextContent(
      /permanent|forever|for good/,
    );
  });

  it("writes nothing until the confirmation is accepted", () => {
    const { onConfirm } = renderDialog();

    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("activity-delete-confirm"));

    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("keeps the entry when the confirmation is dismissed", () => {
    const { onConfirm, onOpenChange } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Keep entry" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange.mock.calls[0]?.[0]).toBe(false);
  });

  it("offers no confirm while the write is pending", () => {
    renderDialog({ isPending: true });

    expect(screen.getByTestId("activity-delete-confirm")).toBeDisabled();
  });

  it("surfaces a failed write at the confirm control", () => {
    renderDialog({ isError: true });

    expect(screen.getByTestId("activity-delete-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
  });
});
