import type {
  PortfolioWarning,
  PortfolioWarningKind,
  Source,
} from "@satbasis/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { makeSource } from "../../../test/backup-fixtures";
import { PortfolioWarnings } from "./portfolio-warnings";

const warning = (
  kind: PortfolioWarningKind,
  count: number | null,
  label: string | null = null,
  sats: number | null = null,
  sourceId: string | null = null,
  checkedAt: number | null = null,
): PortfolioWarning => ({
  id: `${kind}-warning`,
  kind,
  sourceId,
  label,
  count,
  sats,
  checkedAt,
});

const SYNCED_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

const WARNING_CASES: {
  kind: PortfolioWarningKind;
  warning: PortfolioWarning;
  sources?: Source[];
  name: string;
  href: string;
}[] = [
  {
    kind: "unknownBasis",
    warning: warning("unknownBasis", 2),
    name: "2 lots have no known cost basis",
    href: "/activity",
  },
  {
    kind: "pendingOutflow",
    warning: warning("pendingOutflow", 3),
    name: "3 outgoing transfers are still counted as yours",
    href: "/activity",
  },
  {
    kind: "backupAge",
    warning: warning("backupAge", 5),
    name: "Last backup was 5 days ago",
    href: "/settings",
  },
  {
    kind: "syncError",
    warning: warning("syncError", null, "Strike"),
    name: "Strike could not be synced",
    href: "/sources",
  },
  {
    kind: "underivedSpend",
    warning: warning("underivedSpend", 2),
    name: "2 transactions' net figures could not be derived",
    href: "/activity",
  },
  {
    kind: "walletUnlinkedOutput",
    warning: warning(
      "walletUnlinkedOutput",
      2,
      "Cold storage",
      45_000,
      "src_cold",
    ),
    sources: [makeSource({ id: "src_cold", label: "Cold storage" })],
    name: "Cold storage: 2 outputs worth 45,000 sats have no ledger entry, never scanned",
    href: "/sources",
  },
  {
    kind: "estimatedBasisOutflow",
    warning: warning(
      "estimatedBasisOutflow",
      2,
      "Cold storage",
      null,
      "src_cold",
    ),
    name: "Cold storage: 2 outgoing transfers cannot be paired while an estimated basis is stored — you can record them as disposed in Activity",
    href: "/activity",
  },
  {
    kind: "statementLagUnreconciled",
    warning: warning(
      "statementLagUnreconciled",
      null,
      "Strike",
      450_000,
      "src_strike",
    ),
    name: "Strike: 450,000 sats received after the latest statement have no recorded reconciliation — the statement may lag, so run a check in Sources",
    href: "/sources",
  },
];

const renderWarnings = (
  warnings: PortfolioWarning[],
  sources: Source[] = [],
  mobile = false,
) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PortfolioWarnings
        warnings={warnings}
        sources={sources}
        mobile={mobile}
      />
    </NextIntlClientProvider>,
  );

describe("PortfolioWarnings", () => {
  it.each(WARNING_CASES)(
    "links $kind to the screen that resolves it",
    ({ warning: entry, sources: sourcesForCase, name, href }) => {
      renderWarnings([entry], sourcesForCase);

      expect(screen.getAllByRole("link", { name })).toHaveLength(1);
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    },
  );

  it("names the instant of the wallet's last scan when the source has one", () => {
    const lastSyncedAt = Date.UTC(2024, 0, 10, 12, 30);
    const stamp = new Intl.DateTimeFormat("en", SYNCED_FORMAT).format(
      lastSyncedAt,
    );

    renderWarnings(
      [warning("walletUnlinkedOutput", 1, "Cold storage", 12_000, "src_cold")],
      [makeSource({ id: "src_cold", label: "Cold storage", lastSyncedAt })],
    );

    expect(
      screen.getByRole("link", {
        name: `Cold storage: 1 output worth 12,000 sats has no ledger entry, last scanned ${stamp}`,
      }),
    ).toHaveAttribute("href", "/sources");
    expect(screen.queryByText(/never scanned/)).toBeNull();
  });

  it("renders the statement-lag copy naming the check date", () => {
    const checkedAt = Date.UTC(2024, 1, 29, 12, 30);
    const stamp = new Intl.DateTimeFormat("en", SYNCED_FORMAT).format(
      checkedAt,
    );

    renderWarnings([
      warning("statementLag", null, "Strike", 700_000, "src_strike", checkedAt),
    ]);

    expect(
      screen.getByRole("link", {
        name: `Strike: 700,000 sats checked ${stamp} are assumed to be a statement-lagged movement`,
      }),
    ).toHaveAttribute("href", "/sources");
    expect(screen.queryByText(/no explanation yet/)).toBeNull();
  });

  it("renders the unexplained statement-lag copy naming the uncounted sats and check date", () => {
    const checkedAt = Date.UTC(2024, 1, 29, 12, 30);
    const stamp = new Intl.DateTimeFormat("en", SYNCED_FORMAT).format(
      checkedAt,
    );

    renderWarnings([
      warning(
        "statementLagUnexplained",
        null,
        "Strike",
        700_000,
        "src_strike",
        checkedAt,
      ),
    ]);

    expect(
      screen.getByRole("link", {
        name: `Strike: 700,000 sats checked ${stamp} are not counted in the totals until a statement or a fresh check explains them`,
      }),
    ).toHaveAttribute("href", "/sources");
  });

  it("renders the stale statement-lag copy naming the check date and no sats figure", () => {
    const checkedAt = Date.UTC(2024, 1, 29, 12, 30);
    const stamp = new Intl.DateTimeFormat("en", SYNCED_FORMAT).format(
      checkedAt,
    );

    renderWarnings([
      warning(
        "statementLagStale",
        null,
        "Strike",
        null,
        "src_strike",
        checkedAt,
      ),
    ]);

    expect(
      screen.getByRole("link", {
        name: `Strike: the check on ${stamp} no longer matches the ledger — run a fresh check in Sources`,
      }),
    ).toHaveAttribute("href", "/sources");
    expect(screen.queryByText(/not counted/)).toBeNull();
  });

  it("renders the one pinned copy for one transaction and for many", () => {
    const { unmount } = renderWarnings([warning("underivedSpend", 1)]);

    expect(
      screen.getByRole("link", {
        name: "1 transaction's net figure could not be derived",
      }),
    ).toHaveAttribute("href", "/activity");

    unmount();
    renderWarnings([warning("underivedSpend", 7)]);

    expect(
      screen.getByRole("link", {
        name: "7 transactions' net figures could not be derived",
      }),
    ).toHaveAttribute("href", "/activity");
  });

  it("renders one aggregated pending-double-count row with its count and sats and links to Activity", () => {
    renderWarnings([warning("pendingDoubleCount", 3, null, 180_000)]);

    const link = screen.getByRole("link", {
      name: "3 unresolved incoming transfer lots may be double-counted with 180,000 sats",
    });

    expect(link).toHaveAttribute("href", "/activity");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(
      screen.getByTestId("portfolio-warnings").querySelectorAll("li"),
    ).toHaveLength(1);
  });

  it("counts the pending-double-count warning in the collapsed mobile disclosure and reveals its link on expansion", () => {
    renderWarnings(
      [
        warning("unknownBasis", 2),
        warning("pendingOutflow", 1),
        warning("pendingDoubleCount", 1, null, 150_000),
      ],
      [],
      true,
    );

    const toggle = screen.getByTestId("warnings-disclosure");
    const region = screen.getByTestId("warnings-disclosure-region");
    const copy =
      "1 unresolved incoming transfer lot may be double-counted with 150,000 sats";

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("3 warnings");
    expect(region).not.toBeVisible();
    const hiddenLink = Array.from(region.querySelectorAll("a")).find(
      (link) => link.textContent === copy,
    );

    expect(hiddenLink).toHaveAttribute("href", "/activity");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(region).toBeVisible();
    expect(within(region).getByRole("link", { name: copy })).toHaveAttribute(
      "href",
      "/activity",
    );
    expect(screen.getAllByRole("link", { name: copy })).toHaveLength(1);
    expect(screen.getAllByTestId("portfolio-warnings")).toHaveLength(1);
  });

  it("renders exactly one link per warning", () => {
    renderWarnings(WARNING_CASES.map(({ warning: entry }) => entry));

    const links = screen.getAllByRole("link");

    expect(links).toHaveLength(WARNING_CASES.length);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/activity",
      "/activity",
      "/settings",
      "/sources",
      "/activity",
      "/sources",
      "/activity",
      "/sources",
    ]);
  });

  it("renders nothing when nothing warns", () => {
    renderWarnings([]);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByTestId("portfolio-warnings")).toBeNull();
  });

  it("keeps the warning summary visible while collapsed and expands to one link per warning", () => {
    renderWarnings(
      [warning("unknownBasis", 2), warning("pendingOutflow", 3)],
      [],
      true,
    );

    const toggle = screen.getByTestId("warnings-disclosure");
    const region = screen.getByTestId("warnings-disclosure-region");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", region.id);
    expect(toggle).toHaveTextContent("2 warnings");
    expect(toggle).toBeVisible();
    expect(region).not.toBeVisible();
    expect(region.querySelectorAll("a")).toHaveLength(2);

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(region).toBeVisible();
    const links = within(region).getAllByRole("link");

    expect(links).toHaveLength(2);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/activity",
      "/activity",
    ]);
    expect(links[0]).toHaveTextContent("2 lots have no known cost basis");
    expect(links[1]).toHaveTextContent(
      "3 outgoing transfers are still counted as yours",
    );
  });

  it("renders no warnings row below md when nothing warns", () => {
    renderWarnings([], [], true);

    expect(screen.queryByTestId("warnings-disclosure")).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-warnings")).not.toBeInTheDocument();
  });

  it("renders the unreconciled statement-lag copy with the label and summed sats and links to Sources", () => {
    const entry = warning(
      "statementLagUnreconciled",
      null,
      "Strike",
      450_000,
      "src_strike",
    );

    renderWarnings([entry]);

    const link = screen.getByRole("link", {
      name: "Strike: 450,000 sats received after the latest statement have no recorded reconciliation — the statement may lag, so run a check in Sources",
    });

    expect(link).toHaveAttribute("href", "/sources");
    expect(link).not.toHaveTextContent(/checked/);
  });

  it("counts the unreconciled statement-lag warning in the collapsed disclosure and reveals it on expansion", () => {
    const unreconciled = warning(
      "statementLagUnreconciled",
      null,
      "Strike",
      450_000,
      "src_strike",
    );

    renderWarnings([warning("unknownBasis", 2), unreconciled], [], true);

    const toggle = screen.getByTestId("warnings-disclosure");
    const region = screen.getByTestId("warnings-disclosure-region");

    expect(toggle).toHaveTextContent("2 warnings");
    expect(region).not.toBeVisible();

    fireEvent.click(toggle);

    expect(region).toBeVisible();
    expect(
      within(region).getByRole("link", {
        name: "Strike: 450,000 sats received after the latest statement have no recorded reconciliation — the statement may lag, so run a check in Sources",
      }),
    ).toHaveAttribute("href", "/sources");
  });

  it("renders the desktop card and no disclosure row from md", () => {
    renderWarnings([warning("unknownBasis", 2)]);

    expect(screen.queryByTestId("warnings-disclosure")).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-warnings")).toBeVisible();
  });

  it("reads the disclosure row label and summary from the message catalogue", () => {
    render(
      <NextIntlClientProvider
        locale="en"
        messages={{
          ...messages,
          Portfolio: {
            ...messages.Portfolio,
            warningsTitle: "warns-title",
            warningsSummary: "warns-{count}",
          },
        }}
      >
        <PortfolioWarnings
          warnings={[warning("unknownBasis", 2)]}
          sources={[]}
          mobile
        />
      </NextIntlClientProvider>,
    );

    const toggle = screen.getByTestId("warnings-disclosure");

    expect(toggle).toHaveTextContent("warns-title");
    expect(toggle).toHaveTextContent("warns-1");
  });
});
