import type { Source, WalletScan } from "@satbasis/core";
import { makeDemoSource } from "@satbasis/core/fixtures";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { WalletSummary } from "@/lib";
import type {
  ExtensionAnswer,
  WalletScanRunResult,
} from "@/lib/wallet-scan-run";
import messages from "../../../../../messages/en.json";
import { SourceList } from "./source-list";

const MINUTE_MS = 60_000;

const chainSummary = (
  overrides: Partial<WalletSummary["chains"]["external"]> = {},
): WalletSummary["chains"]["external"] => ({
  addresses: 20,
  outputs: 0,
  sats: 0,
  walkedTo: 19,
  boundaryState: "complete",
  gapProven: true,
  coveredAt: null,
  ...overrides,
});

const COMPLETE: WalletSummary = {
  addresses: 40,
  outputs: 2,
  sats: 135_000,
  offersExtension: false,
  chains: {
    external: chainSummary({ outputs: 2, sats: 135_000 }),
    internal: chainSummary(),
  },
};

const BOUNDARY: WalletSummary = {
  ...COMPLETE,
  offersExtension: true,
  chains: {
    external: chainSummary({
      outputs: 2,
      sats: 135_000,
      gapProven: false,
    }),
    internal: chainSummary(),
  },
};

const EMPTY: WalletSummary = {
  addresses: 0,
  outputs: 0,
  sats: 0,
  offersExtension: false,
  chains: { external: chainSummary(), internal: chainSummary() },
};

const COMPLETE_SCAN: WalletScan = {
  status: "complete",
  utxoCount: 2,
  chains: {
    external: {
      gapLimit: 100,
      scannedAddresses: 40,
      usedAddresses: 2,
      boundaryState: "complete",
    },
    internal: {
      gapLimit: 100,
      scannedAddresses: 20,
      usedAddresses: 0,
      boundaryState: "complete",
    },
  },
};

const EXTENSION: ExtensionAnswer = {
  chains: {
    external: {
      chain: 0,
      boundaryState: "complete",
      scannedAddresses: 20,
      usedAddresses: 0,
      walkedTo: 40,
      previousHighestIndex: 19,
      usedBeyondPrevious: true,
      observedBeyond: false,
    },
    internal: {
      chain: 1,
      boundaryState: "complete",
      scannedAddresses: 20,
      usedAddresses: 0,
      walkedTo: 40,
      previousHighestIndex: 19,
      usedBeyondPrevious: false,
      observedBeyond: false,
    },
  },
  addresses: 60,
  outputs: 2,
  receipts: 0,
};

const syncedAgo = (ms: number): number => Date.now() - ms;

const makeSources = (): Source[] => [
  makeDemoSource(),
  makeDemoSource({
    id: "src_cold",
    kind: "wallet",
    label: "Cold storage",
    lastSyncedAt: syncedAgo(5 * MINUTE_MS),
  }),
  makeDemoSource({
    id: "src_boundary",
    kind: "wallet",
    label: "Boundary wallet",
    lastSyncedAt: syncedAgo(2 * MINUTE_MS),
  }),
  makeDemoSource({
    id: "src_passport",
    kind: "wallet",
    label: "Passport",
    status: "error",
    lastSyncedAt: null,
    lastError: "CHAIN_RATE_LIMITED",
  }),
];

const SUMMARIES: Record<string, WalletSummary> = {
  src_cold: COMPLETE,
  src_boundary: BOUNDARY,
  src_passport: EMPTY,
};

type RenderOptions = {
  sources?: Source[];
  summaries?: Record<string, WalletSummary>;
  isScanning?: (sourceId: string) => boolean;
  scanProgress?: (sourceId: string) => WalletScan | null;
  scanResult?: (sourceId: string) => WalletScanRunResult | null;
  onScan?: (source: Source, deeper: boolean) => void;
  onOpenDetails?: (source: Source) => void;
  onReconcile?: (source: Source) => void;
  onRemove?: (source: Source) => void;
};

const renderList = (options: RenderOptions = {}) => {
  const onScan = options.onScan ?? vi.fn();
  const onOpenDetails = options.onOpenDetails ?? vi.fn();
  const onReconcile = options.onReconcile ?? vi.fn();
  const onRemove = options.onRemove ?? vi.fn();
  const sources = options.sources ?? makeSources();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SourceList
        sources={sources}
        summaries={options.summaries ?? SUMMARIES}
        isScanning={options.isScanning ?? (() => false)}
        scanProgress={options.scanProgress ?? (() => null)}
        scanResult={options.scanResult ?? (() => null)}
        onScan={onScan}
        onOpenDetails={onOpenDetails}
        onReconcile={onReconcile}
        onRemove={onRemove}
      />
    </NextIntlClientProvider>,
  );

  return { sources, onScan, onOpenDetails, onReconcile, onRemove };
};

const renderExtensionAnswer = (extension: ExtensionAnswer = EXTENSION) =>
  renderList({
    scanResult: (sourceId) =>
      sourceId === "src_boundary"
        ? {
            ok: true,
            scan: COMPLETE_SCAN,
            receipts: 0,
            source: makeSources()[2],
            extension,
          }
        : null,
  });

const rowFor = (label: string): HTMLElement => {
  const row = screen
    .getAllByTestId("source-row")
    .find((candidate) => within(candidate).queryByText(label) !== null);

  if (row === undefined) {
    throw new Error(`no row for ${label}`);
  }

  return row;
};

describe("SourceList", () => {
  it("names every field of a source", () => {
    renderList();

    expect(screen.getAllByTestId("source-row")).toHaveLength(4);

    for (const name of ["Source", "Type", "Status", "Last synced", "Actions"]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
  });

  it("labels each source with its kind and status", () => {
    renderList();

    expect(screen.getByText("Strike account")).toBeInTheDocument();
    expect(screen.getAllByText("Wallet")).toHaveLength(3);
    expect(screen.getAllByText("Active")).toHaveLength(3);
    expect(screen.getByText("Error")).toBeInTheDocument();
  });

  it("badges a never-synced active source as Never synced", () => {
    const stampedAt = syncedAgo(5 * MINUTE_MS);
    renderList({
      sources: [
        makeDemoSource({
          id: "src_fresh_strike",
          label: "Fresh Strike",
          status: "active",
          lastSyncedAt: null,
        }),
        makeDemoSource({
          id: "src_synced_strike",
          label: "Synced Strike",
          status: "active",
          lastSyncedAt: stampedAt,
        }),
        makeDemoSource({
          id: "src_fresh_wallet",
          kind: "wallet",
          label: "Fresh Wallet",
          status: "active",
          lastSyncedAt: null,
        }),
        makeDemoSource({
          id: "src_synced_wallet",
          kind: "wallet",
          label: "Synced Wallet",
          status: "active",
          lastSyncedAt: stampedAt,
        }),
      ],
      summaries: { src_fresh_wallet: EMPTY, src_synced_wallet: COMPLETE },
    });

    for (const label of ["Fresh Strike", "Fresh Wallet"]) {
      const row = rowFor(label);

      expect(within(row).getByText("Never synced")).toBeInTheDocument();
      expect(within(row).queryByText("Active")).toBeNull();
      expect(within(row).getByText("Never")).toBeInTheDocument();
    }

    for (const label of ["Synced Strike", "Synced Wallet"]) {
      const row = rowFor(label);

      expect(within(row).getByText("Active")).toBeInTheDocument();
      expect(within(row).queryByText("Never synced")).toBeNull();
      expect(within(row).queryByText("Never")).toBeNull();
    }

    expect(
      within(rowFor("Synced Wallet")).getByText("5 minutes ago"),
    ).toBeInTheDocument();
  });

  it("keeps syncing, error and disconnected badges unchanged in either stamp reading", () => {
    const stampedAt = syncedAgo(5 * MINUTE_MS);
    const readings = [
      { status: "syncing", badge: "Syncing" },
      { status: "error", badge: "Error" },
      { status: "disconnected", badge: "Disconnected" },
    ] as const;
    const sources: Source[] = [];
    const summaries: Record<string, WalletSummary> = {};
    let caseIndex = 0;

    for (const reading of readings) {
      for (const lastSyncedAt of [null, stampedAt]) {
        caseIndex += 1;
        const id = `src_case_${caseIndex}`;
        sources.push(
          makeDemoSource({
            id,
            kind: "wallet",
            label: `${reading.badge} ${lastSyncedAt === null ? "unstamped" : "stamped"}`,
            status: reading.status,
            lastSyncedAt,
            lastError: reading.status === "error" ? "CHAIN_RATE_LIMITED" : null,
          }),
        );
        summaries[id] = EMPTY;
      }
    }

    renderList({ sources, summaries });

    for (const reading of readings) {
      for (const stamp of ["unstamped", "stamped"]) {
        const row = rowFor(`${reading.badge} ${stamp}`);

        expect(within(row).getByText(reading.badge)).toBeInTheDocument();
        expect(within(row).queryByText("Never synced")).toBeNull();
        expect(within(row).queryByText("Active")).toBeNull();
        if (stamp === "unstamped") {
          expect(within(row).getByText("Never")).toBeInTheDocument();
        }
        if (reading.status === "error") {
          expect(within(row).getByTestId("source-error")).toHaveTextContent(
            "Too many requests were made in a short time. Wait a minute and try again.",
          );
        }
      }
    }
  });

  it("states a wallet's age from its stored timestamp", () => {
    renderList();

    expect(
      within(rowFor("Cold storage")).getByText("5 minutes ago"),
    ).toBeInTheDocument();
  });

  it("shows a wallet that never synced and its last error", () => {
    renderList();

    const row = rowFor("Passport");

    expect(within(row).getByText("Never")).toBeInTheDocument();
    expect(within(row).getByTestId("source-error")).toHaveTextContent(
      "Too many requests were made in a short time. Wait a minute and try again.",
    );
  });

  it("shows an unreachable chain upstream's message, not its code", () => {
    renderList({
      sources: [
        makeDemoSource({
          id: "src_unreachable",
          kind: "wallet",
          label: "Cold storage",
          status: "error",
          lastSyncedAt: null,
          lastError: "CHAIN_UPSTREAM_UNREACHABLE",
        }),
      ],
      summaries: { src_unreachable: EMPTY },
    });

    const error = within(rowFor("Cold storage")).getByTestId("source-error");

    expect(error).toHaveTextContent(
      "The chain service could not be reached from the relay.",
    );
    expect(error).not.toHaveTextContent("CHAIN_UPSTREAM_UNREACHABLE");
    expect(error).not.toHaveTextContent("Check your connection");
  });

  it("keeps a null last error and a legacy prose last error as they are", () => {
    renderList({
      sources: [
        makeDemoSource({ id: "src_ok", kind: "wallet", label: "No failure" }),
        makeDemoSource({
          id: "src_legacy",
          kind: "wallet",
          label: "Legacy row",
          status: "error",
          lastSyncedAt: null,
          lastError: "The node dropped the connection after 40 addresses.",
        }),
      ],
      summaries: { src_ok: COMPLETE, src_legacy: EMPTY },
    });

    expect(
      within(rowFor("No failure")).queryByTestId("source-error"),
    ).toBeNull();
    expect(
      within(rowFor("Legacy row")).getByTestId("source-error"),
    ).toHaveTextContent("The node dropped the connection after 40 addresses.");
  });

  it("renders no Found column for any kind", () => {
    renderList();

    expect(
      screen.queryByRole("columnheader", { name: "Found at its addresses" }),
    ).toBeNull();
    expect(screen.getAllByRole("columnheader")).toHaveLength(5);

    for (const label of [
      "Strike account",
      "Cold storage",
      "Boundary wallet",
      "Passport",
    ]) {
      const row = rowFor(label);

      expect(within(row).queryByTestId("wallet-found")).toBeNull();
      expect(within(row).queryByTestId("wallet-coverage")).toBeNull();
      expect(within(row).queryByTestId("wallet-coverage-external")).toBeNull();
      expect(within(row).queryByTestId("wallet-coverage-internal")).toBeNull();
      expect(within(row).queryByTestId("wallet-unlinked")).toBeNull();
      expect(within(row).queryByText("—")).toBeNull();
    }
  });

  it("renders an extension control only for a summary that offers one", () => {
    renderList();

    expect(
      within(rowFor("Cold storage")).queryByTestId("wallet-scan-extend"),
    ).toBeNull();
    expect(
      within(rowFor("Passport")).queryByTestId("wallet-scan-extend"),
    ).toBeNull();
    expect(
      within(rowFor("Boundary wallet")).getByTestId("wallet-scan-extend"),
    ).toBeInTheDocument();
  });

  it("offers sync now for a wallet in every status", () => {
    renderList({
      sources: [
        makeDemoSource({ id: "src_a", kind: "wallet", label: "Active wallet" }),
        makeDemoSource({
          id: "src_s",
          kind: "wallet",
          label: "Interrupted",
          status: "syncing",
          lastSyncedAt: null,
        }),
        makeDemoSource({
          id: "src_e",
          kind: "wallet",
          label: "Failed",
          status: "error",
          lastSyncedAt: null,
        }),
      ],
      summaries: { src_a: COMPLETE, src_s: EMPTY, src_e: EMPTY },
    });

    for (const label of ["Active wallet", "Interrupted", "Failed"]) {
      expect(
        within(rowFor(label)).getByTestId("wallet-scan-now"),
      ).toBeEnabled();
    }
  });

  it("asks to sync now and to scan deeper for the row that was clicked", () => {
    const { onScan, sources } = renderList();

    within(rowFor("Cold storage")).getByTestId("wallet-scan-now").click();
    within(rowFor("Boundary wallet")).getByTestId("wallet-scan-extend").click();

    expect(onScan).toHaveBeenNthCalledWith(1, sources[1], false);
    expect(onScan).toHaveBeenNthCalledWith(2, sources[2], true);
  });

  it("renders syncing with progress instead of a stale total", () => {
    renderList({
      isScanning: (sourceId) => sourceId === "src_cold",
      scanProgress: (sourceId) =>
        sourceId === "src_cold"
          ? {
              status: "scanning",
              utxoCount: 0,
              chains: {
                external: {
                  gapLimit: 100,
                  scannedAddresses: 30,
                  usedAddresses: 0,
                  boundaryState: null,
                },
                internal: {
                  gapLimit: 100,
                  scannedAddresses: 10,
                  usedAddresses: 0,
                  boundaryState: null,
                },
              },
            }
          : null,
    });

    const row = rowFor("Cold storage");

    expect(within(row).getByTestId("wallet-syncing")).toHaveTextContent(
      "Scanning… · 40 of 200 addresses scanned",
    );
    expect(within(row).queryByTestId("wallet-found")).toBeNull();
    expect(within(row).getByTestId("wallet-scan-now")).toBeDisabled();
  });

  it("reports the extension answer as statements and counts", () => {
    renderExtensionAnswer();

    expect(screen.getByTestId("wallet-extension-answer")).toBeInTheDocument();
    expect(
      screen.getByTestId("wallet-extension-answer").firstElementChild,
    ).toHaveAttribute("colspan", "5");
    expect(screen.getByTestId("wallet-extension-external")).toHaveTextContent(
      "External chain: no further address was in use.",
    );
    expect(screen.getByTestId("wallet-extension-internal")).toHaveTextContent(
      "Change chain: no further address was in use.",
    );
    expect(screen.getByTestId("wallet-extension-counts")).toHaveTextContent(
      "60 addresses scanned · 2 outputs · 0 receipts written",
    );
  });

  it("states a payment seen past the walk in place of the boundary statement", () => {
    renderExtensionAnswer({
      ...EXTENSION,
      chains: {
        ...EXTENSION.chains,
        external: {
          ...EXTENSION.chains.external,
          observedBeyond: true,
        },
      },
    });

    expect(screen.getByTestId("wallet-extension-external")).toHaveTextContent(
      "External chain: a transaction we saw pays an address beyond the range this walk covered.",
    );
    expect(
      screen.getByTestId("wallet-extension-external"),
    ).not.toHaveTextContent("no further address was in use");
    expect(screen.getByTestId("wallet-extension-internal")).toHaveTextContent(
      "Change chain: no further address was in use.",
    );
  });

  it("C14 — names the stopped walk in the extension answer", () => {
    renderExtensionAnswer({
      ...EXTENSION,
      chains: {
        ...EXTENSION.chains,
        external: {
          ...EXTENSION.chains.external,
          boundaryState: "inconclusive",
        },
      },
    });

    expect(screen.getByTestId("wallet-extension-external")).toHaveTextContent(
      "External chain: an address could not be read",
    );
    expect(screen.getByTestId("wallet-extension-external")).toHaveTextContent(
      "so the addresses past that point were not walked",
    );
    expect(screen.getByTestId("wallet-extension-external")).toHaveTextContent(
      "the rows it recorded are kept",
    );
    expect(screen.getByTestId("wallet-extension-counts")).toHaveTextContent(
      "60 addresses scanned",
    );
  });

  it("C9 — renders a partial walk's refusal in the status cell", () => {
    renderList({
      sources: [
        makeDemoSource({
          id: "src_partial",
          kind: "wallet",
          label: "Cold storage",
          status: "active",
          lastSyncedAt: syncedAgo(5 * MINUTE_MS),
          lastError: "CHAIN_HISTORY_LIMIT_EXCEEDED",
        }),
      ],
      summaries: { src_partial: BOUNDARY },
    });

    const row = rowFor("Cold storage");

    expect(within(row).getByTestId("source-error")).toHaveTextContent(
      "Some addresses could not be read",
    );
    expect(within(row).getByTestId("source-error")).toHaveTextContent(
      "could not be saved on this device",
    );
    expect(within(row).getByTestId("source-error")).toHaveTextContent(
      "these totals are a lower bound",
    );
    expect(within(row).queryByTestId("wallet-found")).toBeNull();
  });

  it("reports a receipts refusal beside the wallet", () => {
    renderList({
      scanResult: (sourceId) =>
        sourceId === "src_boundary"
          ? {
              ok: false,
              reason: "receipts",
              scan: COMPLETE_SCAN,
              source: makeSources()[2],
            }
          : null,
    });

    expect(screen.getByTestId("wallet-scan-refusal")).toHaveTextContent(
      "The wallet and its scan are saved on this device, but its outputs are missing from Activity.",
    );
    expect(
      screen.getByTestId("wallet-scan-refusal").firstElementChild,
    ).toHaveAttribute("colspan", "5");
  });

  it("reports an unavailable wallet rather than a stale total", () => {
    renderList({
      scanResult: (sourceId) =>
        sourceId === "src_boundary"
          ? { ok: false, reason: "unavailable" }
          : null,
    });

    expect(screen.getByTestId("wallet-scan-refusal")).toHaveTextContent(
      "That wallet could not be scanned. Its descriptor is not available on this device.",
    );
  });

  it("leaves a non-wallet row without scan controls or totals", () => {
    renderList();

    const row = rowFor("Strike account");

    expect(within(row).queryByTestId("wallet-scan-now")).toBeNull();
    expect(within(row).queryByTestId("wallet-scan-extend")).toBeNull();
    expect(within(row).queryByTestId("wallet-found")).toBeNull();
    expect(within(row).queryByText("—")).toBeNull();
  });

  it("opens an account's details from its label", () => {
    const { sources, onOpenDetails } = renderList();

    within(rowFor("Strike account")).getByTestId("source-open-details").click();

    expect(onOpenDetails).toHaveBeenCalledWith(sources[0]);
  });

  it("renders the source label as a pointer button underlined only on hover", () => {
    const { sources, onOpenDetails } = renderList();
    const row = rowFor("Strike account");
    const labelControl = within(row).getByTestId("source-open-details");

    expect(labelControl.classList.contains("hover:underline")).toBe(true);
    expect(labelControl.classList.contains("underline")).toBe(false);
    expect(labelControl.classList.contains("cursor-pointer")).toBe(true);
    expect(labelControl.classList.contains("max-w-[10rem]")).toBe(true);
    expect(labelControl).toHaveAccessibleName("Open details for Strike");
    expect(labelControl).toHaveTextContent("Strike");

    labelControl.click();

    expect(onOpenDetails).toHaveBeenCalledWith(sources[0]);
  });

  it("renders no Statements button and a real button naming each source as its label control", () => {
    const { sources } = renderList();

    for (const source of sources) {
      const row = rowFor(source.label);
      const labelControl = within(row).getByTestId("source-open-details");

      expect(within(row).queryByTestId("source-statements")).toBeNull();
      expect(
        within(row).queryByRole("button", { name: "Statements" }),
      ).toBeNull();
      expect(labelControl.tagName).toBe("BUTTON");
      expect(
        within(row).getByRole("button", {
          name: `Open details for ${source.label}`,
        }),
      ).toBe(labelControl);
      expect(labelControl).toHaveTextContent(source.label);
    }
  });

  it("opens an account's reconciliation from a strike row alone", () => {
    const { sources, onReconcile } = renderList();

    within(rowFor("Strike account")).getByTestId("source-reconcile").click();

    expect(onReconcile).toHaveBeenCalledWith(sources[0]);
    expect(
      within(rowFor("Cold storage")).queryByTestId("source-reconcile"),
    ).toBeNull();
  });

  it("opens a wallet's details too, so the no-record state is reachable", () => {
    const { sources, onOpenDetails } = renderList();

    within(rowFor("Cold storage")).getByTestId("source-open-details").click();

    expect(onOpenDetails).toHaveBeenCalledWith(sources[1]);
  });

  it("reports the source a removal was requested for", () => {
    const { sources, onRemove } = renderList();

    within(rowFor("Boundary wallet")).getByTestId("source-remove").click();

    expect(onRemove).toHaveBeenCalledWith(sources[2]);
  });
});
