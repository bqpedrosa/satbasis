import { render, screen } from "@testing-library/react";
import type { PortfolioWarning, PortfolioWarningKind } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { PortfolioWarnings } from "./portfolio-warnings";

const warning = (
  kind: PortfolioWarningKind,
  count: number | null,
  label: string | null = null,
): PortfolioWarning => ({
  id: `${kind}-warning`,
  kind,
  sourceId: null,
  label,
  count,
});

const WARNING_CASES: {
  kind: PortfolioWarningKind;
  warning: PortfolioWarning;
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
];

const renderWarnings = (warnings: PortfolioWarning[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PortfolioWarnings warnings={warnings} />
    </NextIntlClientProvider>,
  );

describe("PortfolioWarnings", () => {
  it.each(WARNING_CASES)(
    "links $kind to the screen that resolves it",
    ({ warning: entry, name, href }) => {
      renderWarnings([entry]);

      expect(screen.getAllByRole("link", { name })).toHaveLength(1);
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    },
  );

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
    ]);
  });

  it("renders nothing when nothing warns", () => {
    renderWarnings([]);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByTestId("portfolio-warnings")).toBeNull();
  });
});
