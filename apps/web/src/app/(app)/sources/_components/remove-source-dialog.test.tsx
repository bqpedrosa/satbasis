import type { LedgerEvent, Source } from "@satbasis/core";
import { makeDemoSource } from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  const { unmount } = render(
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

  return { onConfirm, onOpenChange, unmount };
};

const expectNoStoredKey = (description: HTMLElement) => {
  expect(description).not.toHaveTextContent(/key/i);
  expect(screen.queryByTestId("remove-source-revoke")).not.toBeInTheDocument();
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("RemoveSourceDialog", () => {
  it("names the source being removed", () => {
    renderDialog();

    expect(screen.getByText("Remove Passport?")).toBeInTheDocument();
  });

  it("mentions a stored key only for a strike source that holds one", async () => {
    const source = makeDemoSource({
      id: "src_keyed_strike",
      kind: "strike",
      label: "Keyed Strike",
    });
    await saveStrikeKey(source.id, "fake-strike-key-for-tests");

    renderDialog(source);

    const description = await screen.findByText(/holds no ledger entries/);

    expect(description).toHaveTextContent(
      "This account holds no ledger entries. Removing it also forgets the key stored for it on this device.",
    );
    expect(await screen.findByTestId("remove-source-revoke")).toHaveTextContent(
      "Revoke this key at the exchange side. Removing it here does not revoke it.",
    );
  });

  it("does not mention revocation when the source holds no stored key", async () => {
    renderDialog();

    const description = await screen.findByText(/holds no ledger entries/);

    expect(description).toHaveTextContent(
      "This account holds no ledger entries. Removing it removes this account from this device.",
    );
    expectNoStoredKey(description);
  });

  it("does not mention revocation for a keyless strike account", async () => {
    renderDialog(
      makeDemoSource({ id: "src_keyless_strike", label: "Keyless" }),
    );

    const description = await screen.findByText(/holds no ledger entries/);

    expectNoStoredKey(description);
  });

  it("mentions no key for coinbase, wallet or manual sources even with a stray stored key row", async () => {
    const sources = [
      makeDemoSource({
        id: "src_stray_coinbase",
        kind: "coinbase",
        label: "Coinbase",
      }),
      makeDemoSource({
        id: "src_stray_wallet",
        kind: "wallet",
        label: "Wallet",
      }),
      makeDemoSource({
        id: "src_stray_manual",
        kind: "manual",
        label: "Manual",
      }),
    ];

    for (const source of sources) {
      await saveStrikeKey(source.id, "fake-strike-key-for-tests");
      const { unmount } = renderDialog(source);
      const description = await screen.findByText(/holds no ledger entries/);

      expectNoStoredKey(description);
      unmount();
    }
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

  it("names deleting or moving the entries as the remedy", async () => {
    renderDialog(makeDemoSource());

    const description = await screen.findByText(/Delete them in Activity/);

    expect(description).toHaveTextContent(
      "Delete them in Activity, or move them to another account there, and then remove this one.",
    );
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
  });

  it("does not count an event whose label matches but whose source id differs", async () => {
    renderDialog(makeDemoSource({ id: "src_other", label: "Strike" }));

    await screen.findByText(/holds no ledger entries/);

    expect(
      screen.queryByText(/The ledger keeps them, with your notes/),
    ).not.toBeInTheDocument();
  });

  it("says it is checking the account's holdings and offers no confirm", async () => {
    vi.spyOn(ledgerRepository, "listEvents").mockImplementation(
      () => new Promise<never>(() => {}),
    );

    const { onOpenChange } = renderDialog();

    expect(
      screen.getByText(/Checking what this account holds/),
    ).toBeInTheDocument();
    expect(screen.getByText("Keep source")).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-count-retry"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-write-error"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Keep source"));

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });

  it("names the failed check and offers a retry without the confirm action", async () => {
    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("the ledger is unavailable"),
    );

    renderDialog();

    expect(
      await screen.findByText(/Couldn't check what this account holds/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("remove-source-count-retry")).toHaveTextContent(
      "Retry",
    );
    expect(screen.getByText("Keep source")).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-write-error"),
    ).not.toBeInTheDocument();
  });

  it("follows the refusal after a retry that succeeds", async () => {
    const source = removalCandidate();
    vi.spyOn(ledgerRepository, "listEvents")
      .mockRejectedValueOnce(new Error("the ledger is unavailable"))
      .mockResolvedValue([
        makeAcquisitionEvent({
          id: "evt_owned",
          externalId: "tx_owned",
          sourceId: source.id,
          sourceLabel: source.label,
        }),
      ]);

    renderDialog(source);

    await screen.findByText(/Couldn't check what this account holds/);
    fireEvent.click(screen.getByTestId("remove-source-count-retry"));

    expect(
      await screen.findByText(/still holds 1 ledger entry/),
    ).toBeInTheDocument();
    expect(screen.getByText("Keep source")).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
    ).not.toBeInTheDocument();
  });

  it("allows the removal after a retry that succeeds with no entries", async () => {
    vi.spyOn(ledgerRepository, "listEvents")
      .mockRejectedValueOnce(new Error("the ledger is unavailable"))
      .mockResolvedValue([]);

    renderDialog();

    await screen.findByText(/Couldn't check what this account holds/);
    fireEvent.click(screen.getByTestId("remove-source-count-retry"));

    expect(
      await screen.findByText(/holds no ledger entries/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("remove-source-confirm")).toHaveTextContent(
      "Remove source",
    );
    expect(
      screen.queryByTestId("remove-source-count-retry"),
    ).not.toBeInTheDocument();
  });

  it("returns to the failed state when the retry fails again", async () => {
    let rejectRetry: (error: Error) => void = () => {};
    const retryRead = new Promise<LedgerEvent[]>((_resolve, reject) => {
      rejectRetry = reject;
    });
    vi.spyOn(ledgerRepository, "listEvents")
      .mockRejectedValueOnce(new Error("the ledger is unavailable"))
      .mockImplementationOnce(() => retryRead);

    renderDialog();

    await screen.findByText(/Couldn't check what this account holds/);
    fireEvent.click(screen.getByTestId("remove-source-count-retry"));

    await waitFor(() => {
      expect(
        screen.getByText(/Checking what this account holds/),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByTestId("remove-source-count-retry"),
    ).not.toBeInTheDocument();

    rejectRetry(new Error("the ledger is still unavailable"));

    expect(
      await screen.findByTestId("remove-source-count-retry"),
    ).toHaveTextContent("Retry");
    expect(
      screen.getByText(/Couldn't check what this account holds/),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-source-confirm"),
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
