import type { ScanFailureCode, Source, WalletScan } from "@satbasis/core";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_CORRUPTED_DESCRIPTOR,
  DEMO_NON_ACCOUNT_DESCRIPTOR,
  DEMO_SECOND_ACCOUNT_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
} from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearChainState,
  clearSources,
  ledgerRepository,
  listSources,
  readWalletDescriptor,
  sourceRepository,
} from "@/lib/db";
import messages from "../../../../../messages/en.json";
import { spyOnConsoleSinks } from "../../../../test/console-sinks";
import { WalletDescriptorForm } from "./wallet-descriptor-form";

const scanMock = vi.hoisted(() => {
  const scanning = (): WalletScan => ({
    status: "scanning",
    utxoCount: 0,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 0,
        usedAddresses: 0,
        boundaryState: null,
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 0,
        usedAddresses: 0,
        boundaryState: null,
      },
    },
  });

  const complete: WalletScan = {
    status: "complete",
    utxoCount: 4,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 12,
        boundaryState: "complete",
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 20,
        boundaryState: "limitReachedBoundaryUsed",
      },
    },
  };

  const empty: WalletScan = {
    status: "complete",
    utxoCount: 0,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 0,
        boundaryState: "complete",
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 0,
        boundaryState: "complete",
      },
    },
  };

  const unusedBoundary: WalletScan = {
    ...empty,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 1,
        boundaryState: "limitReachedBoundaryUnused",
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 0,
        boundaryState: "complete",
      },
    },
  };

  const stoppedUnused: WalletScan = {
    status: "complete",
    utxoCount: 0,
    chains: {
      external: {
        gapLimit: 20,
        scannedAddresses: 4,
        usedAddresses: 0,
        boundaryState: "inconclusive",
      },
      internal: {
        gapLimit: 20,
        scannedAddresses: 20,
        usedAddresses: 0,
        boundaryState: "complete",
      },
    },
  };

  return {
    scanning,
    complete,
    empty,
    unusedBoundary,
    stoppedUnused,
    override: { current: null as WalletScan | null },
    failure: { current: null as ScanFailureCode | null },
    receiptsFailure: { current: false },
  };
});

const sourceFor = (walletId: string, status: Source["status"]): Source => ({
  id: walletId,
  kind: "wallet",
  label: "Cold storage",
  status,
  lastSyncedAt: status === "active" ? Date.now() : null,
  lastError: null,
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

vi.mock("@/lib/wallet-scan-run", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wallet-scan-run")>();

  return {
    ...actual,
    runWalletScan: async (input: {
      walletId: string;
      onProgress?: (scan: WalletScan) => void;
    }) => {
      input.onProgress?.(scanMock.scanning());
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

      if (scanMock.failure.current !== null) {
        return {
          ok: false as const,
          reason: "scan" as const,
          code: scanMock.failure.current,
          scan: { ...scanMock.scanning(), status: "error" as const },
          source: sourceFor(input.walletId, "error"),
        };
      }

      const scan = scanMock.override.current ?? scanMock.complete;

      if (scanMock.receiptsFailure.current) {
        return {
          ok: false as const,
          reason: "receipts" as const,
          scan,
          source: sourceFor(input.walletId, "active"),
        };
      }

      return {
        ok: true as const,
        scan,
        receipts: 1,
        source: sourceFor(input.walletId, "active"),
        extension: null,
      };
    },
  };
});

const renderForm = (onDone = vi.fn()) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <WalletDescriptorForm onDone={onDone} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onDone, queryClient };
};

const fill = (label: string, descriptor: string) => {
  fireEvent.change(screen.getByTestId("source-label-input"), {
    target: { value: label },
  });
  fireEvent.change(screen.getByTestId("wallet-descriptor-input"), {
    target: { value: descriptor },
  });
};

const submit = () => {
  const form = screen.getByTestId("wallet-descriptor-submit").closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

const chooseAccountType = (name: string) => {
  fireEvent.click(screen.getByRole("radio", { name }));
};

const waitForResults = () =>
  waitFor(
    () => {
      expect(screen.getByTestId("wallet-results")).toBeInTheDocument();
    },
    { timeout: 3000 },
  );

const submitLedgerScan = async (override: WalletScan) => {
  scanMock.override.current = override;
  renderForm();
  fill("Ledger", DEMO_WALLET_DESCRIPTOR);
  submit();
  await waitForResults();
};

beforeEach(async () => {
  await ledgerRepository.clear();
  await clearSources();
  await clearChainState();
});

afterEach(() => {
  scanMock.override.current = null;
  scanMock.failure.current = null;
  scanMock.receiptsFailure.current = false;
  vi.restoreAllMocks();
});

describe("WalletDescriptorForm", () => {
  it("labels every account type with its address prefix", () => {
    renderForm();

    const group = screen.getByRole("group", { name: "Account type" });

    expect(group.tagName).toBe("FIELDSET");

    const radios = within(group).getAllByRole("radio");

    expect(radios).toHaveLength(4);
    expect(radios[0]).toHaveAccessibleName("Native segwit (BIP84) · bc1q…");
    expect(radios[1]).toHaveAccessibleName("Nested segwit (BIP49) · 3…");
    expect(radios[2]).toHaveAccessibleName("Legacy (BIP44) · 1…");
    expect(radios[3]).toHaveAccessibleName("Taproot (BIP86) · bc1p…");
  });

  it("names the selected type's prefix", () => {
    renderForm();

    const prefixLine = screen.getByTestId("wallet-account-type-prefix");

    expect(prefixLine).toHaveTextContent(
      "Native segwit (BIP84) addresses start with bc1q…",
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    const selections = [
      {
        name: "Nested segwit (BIP49) · 3…",
        line: "Nested segwit (BIP49) addresses start with 3…",
      },
      {
        name: "Legacy (BIP44) · 1…",
        line: "Legacy (BIP44) addresses start with 1…",
      },
      {
        name: "Taproot (BIP86) · bc1p…",
        line: "Taproot (BIP86) addresses start with bc1p…",
      },
      {
        name: "Native segwit (BIP84) · bc1q…",
        line: "Native segwit (BIP84) addresses start with bc1q…",
      },
    ];

    for (const selection of selections) {
      chooseAccountType(selection.name);

      expect(prefixLine).toHaveTextContent(selection.line);
    }
  });

  it("links the helper line to the account type group", () => {
    renderForm();

    const group = screen.getByRole("group", { name: "Account type" });
    const helper = screen.getByTestId("wallet-account-type-helper");

    expect(helper).toHaveTextContent(
      "Check the first characters of a receive address from the account.",
    );
    expect(group).toHaveAttribute("aria-describedby", helper.id);
    expect(group).toHaveAccessibleDescription(
      "Check the first characters of a receive address from the account.",
    );
  });

  it("opens the account type reference beside its disclosure", () => {
    renderForm();

    const toggle = screen.getByRole("button", {
      name: "How do I know my account type?",
    });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");

    const table = screen.getByRole("table");

    expect(
      within(table).getByRole("columnheader", { name: "Address prefix" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "Account type" }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", {
        name: "Ledger Live account name",
      }),
    ).toBeInTheDocument();

    const rows = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      );

    expect(rows).toEqual([
      ["bc1q…", "Native segwit", "Bitcoin"],
      ["3…", "Nested segwit", "Bitcoin"],
      ["1…", "Legacy", "Bitcoin Legacy"],
      ["bc1p…", "Taproot", "Bitcoin Taproot"],
    ]);
    expect(
      screen.getByTestId("wallet-account-type-reference-note"),
    ).toHaveTextContent("xpub/zpub label says nothing about the account type");
  });

  it("asks for a label before deriving anything", () => {
    const { onDone } = renderForm();

    fill("", DEMO_WALLET_DESCRIPTOR);
    submit();

    expect(screen.getByText("Give this source a label.")).toBeInTheDocument();
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("rejects a value that is not an extended public key", async () => {
    const { onDone } = renderForm();

    fill("Cold storage", "not a key at all");
    submit();

    expect(
      await screen.findByTestId("wallet-descriptor-error"),
    ).toHaveTextContent("That does not look like an extended public key.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("rejects a key that fails its checksum", async () => {
    const { onDone } = renderForm();

    fill("Cold storage", DEMO_CORRUPTED_DESCRIPTOR);
    submit();

    expect(
      await screen.findByTestId("wallet-descriptor-error"),
    ).toHaveTextContent("did not pass its checksum");
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("rejects a key that is not account level", async () => {
    const { onDone } = renderForm();

    fill("Cold storage", DEMO_NON_ACCOUNT_DESCRIPTOR);
    submit();

    expect(
      await screen.findByTestId("wallet-descriptor-error"),
    ).toHaveTextContent("not an account key");
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("asks before reading an xpub as a native segwit account", async () => {
    const { onDone } = renderForm();

    fill("Ledger", DEMO_XPUB_DESCRIPTOR);
    submit();

    const notice = await screen.findByTestId("wallet-prefix-notice");

    expect(notice).toHaveTextContent(
      "Confirm the xpub is a Native segwit (BIP84) account",
    );
    expect(notice).toHaveTextContent("this is a Native segwit (BIP84) account");
    expect(screen.getByTestId("wallet-prefix-confirm")).toBeInTheDocument();
    expect(
      screen.queryByTestId("wallet-descriptor-error"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("asks for confirmation naming the declared type before reading a legacy xpub", async () => {
    const { onDone } = renderForm();

    chooseAccountType("Legacy (BIP44) · 1…");
    fill("Old wallet", DEMO_BIP44_XPUB_DESCRIPTOR);
    submit();

    const notice = await screen.findByTestId("wallet-prefix-notice");

    expect(notice).toHaveTextContent(
      "Confirm the xpub is a Legacy (BIP44) account",
    );
    expect(notice).toHaveTextContent(
      "I checked, and this is a Legacy (BIP44) account",
    );
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("asks for confirmation naming nested segwit before reading its xpub", async () => {
    renderForm();

    chooseAccountType("Nested segwit (BIP49) · 3…");
    fill("Nested wallet", DEMO_XPUB_DESCRIPTOR);
    submit();

    const notice = await screen.findByTestId("wallet-prefix-notice");

    expect(notice).toHaveTextContent(
      "Confirm the xpub is a Nested segwit (BIP49) account",
    );
    expect(notice).toHaveTextContent("this is a Nested segwit (BIP49) account");
  });

  it("derives a legacy account once confirmed", async () => {
    renderForm();

    chooseAccountType("Legacy (BIP44) · 1…");
    fill("Old wallet", DEMO_BIP44_XPUB_DESCRIPTOR);
    submit();

    fireEvent.click(await screen.findByTestId("wallet-prefix-confirm"));
    submit();

    await waitForResults();

    const stored = (await listSources()).find(
      (source) => source.label === "Old wallet",
    );
    const record = await readWalletDescriptor(stored?.id ?? "");

    expect(record).toMatchObject({ descriptor: DEMO_BIP44_XPUB_DESCRIPTOR });
    expect(record?.scriptType).toBe("p2pkh");
  });

  it("derives a nested segwit account from a ypub", async () => {
    renderForm();

    chooseAccountType("Nested segwit (BIP49) · 3…");
    fill("Nested wallet", DEMO_BIP49_YPUB_DESCRIPTOR);
    submit();

    await waitForResults();

    const stored = (await listSources()).find(
      (source) => source.label === "Nested wallet",
    );
    const record = await readWalletDescriptor(stored?.id ?? "");

    expect(record).toMatchObject({ descriptor: DEMO_BIP49_YPUB_DESCRIPTOR });
    expect(record?.scriptType).toBe("p2sh-p2wpkh");
  });

  it("asks for confirmation naming taproot before reading an xpub", async () => {
    renderForm();

    chooseAccountType("Taproot (BIP86) · bc1p…");
    fill("Taproot wallet", DEMO_BIP86_XPUB_DESCRIPTOR);
    submit();

    const notice = await screen.findByTestId("wallet-prefix-notice");

    expect(notice).toHaveTextContent(
      "Confirm the xpub is a Taproot (BIP86) account",
    );
    expect(notice).toHaveTextContent(
      "I checked, and this is a Taproot (BIP86) account",
    );
    expect(notice).not.toHaveTextContent(
      "native segwit, nested segwit or legacy",
    );
    expect(screen.getByTestId("wallet-prefix-confirm")).toBeInTheDocument();
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
  });

  it("derives a taproot account once confirmed", async () => {
    renderForm();

    chooseAccountType("Taproot (BIP86) · bc1p…");
    fill("Taproot wallet", DEMO_BIP86_XPUB_DESCRIPTOR);
    submit();

    fireEvent.click(await screen.findByTestId("wallet-prefix-confirm"));
    submit();

    await waitForResults();

    const stored = (await listSources()).find(
      (source) => source.label === "Taproot wallet",
    );
    const record = await readWalletDescriptor(stored?.id ?? "");

    expect(record).toMatchObject({ descriptor: DEMO_BIP86_XPUB_DESCRIPTOR });
    expect(record?.scriptType).toBe("p2tr");
    expect(screen.getByTestId("wallet-scan-done")).toHaveTextContent(
      "4 UTXOs found",
    );
  });

  it("derives from an xpub once the account type is confirmed", async () => {
    renderForm();

    fill("Ledger", DEMO_XPUB_DESCRIPTOR);
    submit();

    fireEvent.click(await screen.findByTestId("wallet-prefix-confirm"));
    submit();

    await waitForResults();

    const stored = (await listSources()).find(
      (source) => source.label === "Ledger",
    );
    const record = await readWalletDescriptor(stored?.id ?? "");

    expect(record?.scriptType).toBe("p2wpkh");
    expect(screen.getByTestId("wallet-scan-done")).toHaveTextContent(
      "4 UTXOs found",
    );
  });

  it("shows derivation progress and then the gap-limit results", async () => {
    const { onDone } = renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    await waitFor(
      () => {
        expect(screen.getByTestId("wallet-progress")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    await waitForResults();

    expect(screen.getByTestId("wallet-scan-done")).toHaveTextContent(
      "4 UTXOs found",
    );
    expect(screen.getByTestId("wallet-chain-external")).toHaveTextContent(
      "20 scanned",
    );
    expect(screen.getByTestId("wallet-chain-external")).toHaveTextContent(
      "12 used",
    );
    expect(screen.getByTestId("wallet-boundary-external")).toHaveTextContent(
      "Walked to the end of this chain's activity.",
    );
    expect(screen.getByTestId("wallet-boundary-internal")).toHaveTextContent(
      "The walk stopped after 20 addresses with the last one used",
    );
    expect(screen.getByTestId("wallet-boundary-internal")).toHaveTextContent(
      "may hold funds",
    );
    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("wallet-scan-done-button"));

    expect(onDone).toHaveBeenCalledOnce();
  });

  it("distinguishes a limit reached on an unused boundary from missing funds", async () => {
    scanMock.override.current = scanMock.unusedBoundary;
    renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    await waitForResults();

    expect(screen.getByTestId("wallet-boundary-external")).toHaveTextContent(
      "the addresses at the edge were unused",
    );
    expect(
      screen.getByTestId("wallet-boundary-external"),
    ).not.toHaveTextContent("may hold funds");
    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();
  });

  it("presents a failed scan as failed rather than as an empty wallet", async () => {
    scanMock.failure.current = "CHAIN_RELAY_UNREACHABLE";
    renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    expect(await screen.findByTestId("wallet-scan-failed")).toHaveTextContent(
      "The chain service could not be reached.",
    );
    expect(screen.queryByTestId("wallet-results")).not.toBeInTheDocument();
    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();
    expect(screen.queryByTestId("wallet-progress")).not.toBeInTheDocument();
    expect(screen.getByTestId("wallet-scan-failed-button")).toBeInTheDocument();
  });

  it("presents an unreachable chain upstream as itself in the scan panel", async () => {
    scanMock.failure.current = "CHAIN_UPSTREAM_UNREACHABLE";
    renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    const panel = await screen.findByTestId("wallet-scan-failed");

    expect(panel).toHaveTextContent(
      "The chain service could not be reached from the relay.",
    );
    expect(panel).not.toHaveTextContent("MISSING_MESSAGE");
    expect(panel).not.toHaveTextContent("CHAIN_UPSTREAM_UNREACHABLE");
    expect(panel).not.toHaveTextContent("Check your connection");
  });

  it("C14, C10 — names the chain a walk stopped on and claims no complete history", async () => {
    scanMock.override.current = scanMock.stoppedUnused;
    renderForm();

    fill("Ledger", DEMO_WALLET_DESCRIPTOR);
    submit();

    await waitForResults();

    expect(screen.getByTestId("wallet-scan-done")).toHaveTextContent(
      "these totals are a lower bound",
    );
    expect(screen.getByTestId("wallet-scan-done")).not.toHaveTextContent(
      "Scan complete",
    );
    expect(screen.getByTestId("wallet-boundary-external")).toHaveTextContent(
      "An address could not be read",
    );
    expect(screen.getByTestId("wallet-boundary-external")).toHaveTextContent(
      "the rows it recorded are kept",
    );
    expect(screen.getByTestId("wallet-boundary-internal")).toHaveTextContent(
      "Walked to the end of this chain's activity.",
    );
    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();
  });

  it("warns that the declared account type is probably wrong", async () => {
    await submitLedgerScan(scanMock.empty);

    const warning = screen.getByTestId("wallet-empty-scan");

    expect(warning).toHaveTextContent(
      "the declared account type is probably wrong",
    );
    expect(warning).not.toHaveTextContent("native segwit");
  });

  it("suppresses the empty-account warning when a chain stops at a limit", async () => {
    await submitLedgerScan(scanMock.unusedBoundary);

    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();
  });

  it("suppresses the empty-account warning when a chain is inconclusive", async () => {
    await submitLedgerScan(scanMock.stoppedUnused);

    expect(screen.queryByTestId("wallet-empty-scan")).not.toBeInTheDocument();
  });

  it("surfaces a storage failure at the submit control", async () => {
    vi.spyOn(sourceRepository, "saveWalletSource").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    expect(
      await screen.findByTestId("wallet-descriptor-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
  });

  it("surfaces a failed receipt write beside the scan results", async () => {
    scanMock.receiptsFailure.current = true;
    const { onDone } = renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    expect(
      await screen.findByTestId("wallet-receipts-error"),
    ).toHaveTextContent(
      "The wallet and its scan are saved on this device, but its outputs are missing from Activity.",
    );
    expect(screen.getByTestId("wallet-results")).toBeInTheDocument();
    expect(screen.queryByTestId("wallet-descriptor-write-error")).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect((await listSources()).map((source) => source.label)).toContain(
      "Cold storage",
    );
  });

  it("renders the duplicate descriptor refusal at the descriptor field", async () => {
    await sourceRepository.saveWalletSource({
      source: sourceFor("src_ledger", "active"),
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });
    const { onDone } = renderForm();

    fill("Ledger cold", DEMO_WALLET_DESCRIPTOR);
    submit();

    expect(
      await screen.findByTestId("wallet-descriptor-error"),
    ).toHaveTextContent(
      "This account is already added as Cold storage. Adding it again would watch the same addresses twice.",
    );
    expect(screen.getByTestId("wallet-descriptor-input")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByTestId("wallet-descriptor-input")).toHaveValue(
      DEMO_WALLET_DESCRIPTOR,
    );
    expect(screen.getByTestId("source-label-input")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(screen.queryByTestId("wallet-scan")).not.toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("keeps the label refusal on the label field", async () => {
    await sourceRepository.saveWalletSource({
      source: sourceFor("src_ledger", "active"),
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });
    renderForm();

    fill("  cold STORAGE ", DEMO_SECOND_ACCOUNT_DESCRIPTOR);
    submit();

    expect(
      await screen.findByText(
        "A source labelled Cold storage already exists. Add to that account or choose another label.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-label-input")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      screen.queryByTestId("wallet-descriptor-error"),
    ).not.toBeInTheDocument();
  });

  it("keeps the descriptor out of every log sink", async () => {
    const spies = spyOnConsoleSinks();
    renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    await waitForResults();

    const stored = (await listSources()).find(
      (source) => source.label === "Cold storage",
    );

    expect(await readWalletDescriptor(stored?.id ?? "")).toMatchObject({
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });

    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(
        DEMO_WALLET_DESCRIPTOR,
      );
    }
  });

  it("clears the descriptor once the wallet is added", async () => {
    const { queryClient } = renderForm();

    fill("Cold storage", DEMO_WALLET_DESCRIPTOR);
    submit();

    await waitForResults();

    const dump = JSON.stringify(
      queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state.variables),
    );

    expect(dump).not.toContain(DEMO_WALLET_DESCRIPTOR);
    expect(document.body.textContent).not.toContain(DEMO_WALLET_DESCRIPTOR);
  });
});
