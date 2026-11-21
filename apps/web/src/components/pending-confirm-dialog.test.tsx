import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PendingConfirmDialog } from "./pending-confirm-dialog";

const renderDialog = (isPending: boolean) => {
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();

  render(
    <PendingConfirmDialog
      cancelLabel="Keep it"
      confirmLabel="Delete everything"
      confirmTestId="pending-confirm"
      dialogTestId="pending-dialog"
      isPending={isPending}
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
      open
      pendingLabel="Deleting…"
    >
      <AlertDialogHeader>
        <AlertDialogTitle>Delete it?</AlertDialogTitle>
      </AlertDialogHeader>
    </PendingConfirmDialog>,
  );

  return { onConfirm, onOpenChange };
};

describe("PendingConfirmDialog", () => {
  it("renders its header, the idle label and an enabled confirm", () => {
    renderDialog(false);

    const confirm = screen.getByTestId("pending-confirm");

    expect(screen.getByTestId("pending-dialog")).toBeVisible();
    expect(screen.getByText("Delete it?")).toBeVisible();
    expect(confirm).toHaveTextContent("Delete everything");
    expect(confirm).toBeEnabled();
    expect(screen.queryByTestId("pending-confirm-spinner")).toBeNull();
    expect(screen.getByRole("button", { name: "Keep it" })).toBeEnabled();
  });

  it("disables both controls and names the work while pending", () => {
    renderDialog(true);

    const confirm = screen.getByTestId("pending-confirm");
    const spinner = screen.getByTestId("pending-confirm-spinner");

    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute("aria-busy", "true");
    expect(confirm).toHaveTextContent("Deleting…");
    expect(confirm).toHaveAccessibleName("Deleting…");
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Keep it" })).toBeDisabled();
  });

  it("submits once when the confirm is activated", () => {
    const { onConfirm } = renderDialog(false);

    fireEvent.click(screen.getByTestId("pending-confirm"));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does not submit while pending", () => {
    const { onConfirm } = renderDialog(true);

    fireEvent.click(screen.getByTestId("pending-confirm"));

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closes on Escape when no submission is pending", () => {
    const { onOpenChange } = renderDialog(false);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("refuses Escape while the submission is pending", () => {
    const { onOpenChange } = renderDialog(true);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("pending-dialog")).toBeVisible();
  });

  it("keeps the dialog open through a backdrop press while the submission is pending", () => {
    const { onOpenChange } = renderDialog(true);
    const backdrop = document.querySelector(
      '[data-slot="alert-dialog-overlay"]',
    );

    expect(backdrop).not.toBeNull();

    fireEvent.pointerDown(backdrop as Element);
    fireEvent.click(backdrop as Element);

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("pending-dialog")).toBeVisible();
  });
});
