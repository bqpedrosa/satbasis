import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Source } from "@zk-sats/core";
import { makeDemoSource } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerRepository, saveStrikeKey } from "@/lib/db";
import messages from "../../../../../messages/en.json";
import { makeAcquisitionEvent } from "../../../../test/backup-fixtures";
import { RemoveSourceDialog } from "./remove-source-dialog";

const removalCandidate = (): Source =>
  makeDemoSource({ id: "src_passport", kind: "wallet", label: "Passport" });

const renderDialog = (
  source: Source = removalCandidate(),
  onConfirm = vi.fn(),
  onOpenChange = vi.fn(),
  state: { isError?: boolean; isPending?: boolean } = {},
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <RemoveSourceDialog
          source={source}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
          isPending={state.isPending ?? false}
          isError={state.isError ?? false}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onConfirm, onOpenChange };
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("RemoveSourceDialog", () => {
  it("names the source being removed", () => {
    renderDialog();

    expect(screen.getByText("Remove Passport?")).toBeInTheDocument();
  });

  it("reminds the user to revoke a stored key", async () => {
    await saveStrikeKey("src_passport", "fake-strike-key-for-tests");

    renderDialog();

    expect(await screen.findByTestId("remove-source-revoke")).toHaveTextContent(
      "Revoke this key on Strike's side.",
    );
  });

  it("does not mention revocation when the source holds no stored key", async () => {
    renderDialog();

    await screen.findByTestId("remove-source-confirm");

    expect(
      screen.queryByTestId("remove-source-revoke"),
    ).not.toBeInTheDocument();
  });

  it("does not mention revocation for a keyless strike account", async () => {
    renderDialog(
      makeDemoSource({ id: "src_keyless_strike", label: "Keyless" }),
    );

    await screen.findByText(/holds no ledger entries/);

    expect(
      screen.queryByTestId("remove-source-revoke"),
    ).not.toBeInTheDocument();
  });

  it("refuses while the account owns ledger entries and names the count", async () => {
    const { onConfirm } = renderDialog(makeDemoSource());

    expect(
      await screen.findByText(/The ledger keeps them, with your notes/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/still holds \d+ ledger entries/),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("does not count an event whose label matches but whose source id differs", async () => {
    renderDialog(makeDemoSource({ id: "src_other", label: "Strike" }));

    await screen.findByText(/holds no ledger entries/);

    expect(
      screen.queryByText(/The ledger keeps them, with your notes/),
    ).not.toBeInTheDocument();
  });

  it("confirms the removal when the account owns nothing", async () => {
    const { onConfirm } = renderDialog();

    await screen.findByText(/holds no ledger entries/);
    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("refuses when the same account is reopened after it gains an entry", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const source = removalCandidate();
    const element = (target: Source | null) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          {target === null ? null : (
            <RemoveSourceDialog
              source={target}
              onConfirm={vi.fn()}
              onOpenChange={vi.fn()}
              isPending={false}
              isError={false}
            />
          )}
        </QueryClientProvider>
      </NextIntlClientProvider>
    );
    const { rerender } = render(element(source));

    await screen.findByText(/holds no ledger entries/);

    rerender(element(null));

    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({
        id: "evt_owned",
        externalId: "tx_owned",
        sourceId: source.id,
        sourceLabel: source.label,
      }),
    ]);

    rerender(element(source));

    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/holds no ledger entries/),
    ).not.toBeInTheDocument();

    expect(
      await screen.findByText(/still holds 1 ledger entry/),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
  });

  it("shows the revoke line for a refused account that holds a key", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");

    renderDialog(makeDemoSource());

    await screen.findByText(/The ledger keeps them/);

    expect(
      await screen.findByTestId("remove-source-revoke"),
    ).toBeInTheDocument();
  });

  it("surfaces a storage write failure at the confirm control", async () => {
    renderDialog(removalCandidate(), vi.fn(), vi.fn(), { isError: true });

    expect(
      await screen.findByTestId("remove-source-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
  });

  it("writes nothing when no confirm path is offered", async () => {
    const { onConfirm } = renderDialog(makeDemoSource());

    await screen.findByText(/The ledger keeps them/);

    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByTestId("remove-source-confirm")).toBeNull();
    });
  });
});
