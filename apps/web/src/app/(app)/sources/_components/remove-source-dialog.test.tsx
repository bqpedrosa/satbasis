import { fireEvent, render, screen } from "@testing-library/react";
import type { Source } from "@zk-sats/core";
import { makeDemoSource } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { RemoveSourceDialog } from "./remove-source-dialog";

const renderDialog = (
  source: Source | null = makeDemoSource(),
  onConfirm = vi.fn(),
  onOpenChange = vi.fn(),
) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RemoveSourceDialog
        source={source}
        onConfirm={onConfirm}
        onOpenChange={onOpenChange}
      />
    </NextIntlClientProvider>,
  );

  return { onConfirm, onOpenChange };
};

describe("RemoveSourceDialog", () => {
  it("names the source being removed", () => {
    renderDialog();

    expect(screen.getByText("Remove Strike?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ledger entries already imported from this source are kept.",
      ),
    ).toBeInTheDocument();
  });

  it("reminds the user to revoke an exchange key", () => {
    renderDialog();

    expect(screen.getByTestId("remove-source-revoke")).toHaveTextContent(
      "Revoke this key on Strike's side.",
    );
  });

  it("does not mention revocation for a wallet", () => {
    renderDialog(makeDemoSource({ kind: "wallet", label: "Cold storage" }));

    expect(
      screen.queryByTestId("remove-source-revoke"),
    ).not.toBeInTheDocument();
  });

  it("confirms the removal", () => {
    const { onConfirm } = renderDialog();

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("is closed when there is no source", () => {
    renderDialog(null);

    expect(
      screen.queryByTestId("remove-source-dialog"),
    ).not.toBeInTheDocument();
  });
});
