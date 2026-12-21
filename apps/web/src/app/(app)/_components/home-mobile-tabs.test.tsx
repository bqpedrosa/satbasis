import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { HomeMobileTabs } from "./home-mobile-tabs";

const renderTabs = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <HomeMobileTabs
        portfolio={<div data-testid="portfolio-slot">Portfolio content</div>}
        price={<div data-testid="price-slot">Price content</div>}
      />
    </NextIntlClientProvider>,
  );

describe("HomeMobileTabs", () => {
  it("defaults to Portfolio and exposes the selected option to assistive technology", () => {
    renderTabs();

    expect(
      screen.getByRole("tablist", { name: "Home section" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Portfolio" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Price" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByRole("tabpanel", { name: "Portfolio" })).toBeVisible();
    expect(screen.getByTestId("portfolio-slot")).toBeVisible();
    expect(screen.queryByTestId("price-slot")).not.toBeInTheDocument();
  });

  it("renders only the chosen section after switching", () => {
    renderTabs();

    fireEvent.click(screen.getByRole("tab", { name: "Price" }));

    expect(screen.getByRole("tab", { name: "Price" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Portfolio" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByRole("tabpanel", { name: "Price" })).toBeVisible();
    expect(screen.getByTestId("price-slot")).toBeVisible();
    expect(screen.queryByTestId("portfolio-slot")).not.toBeInTheDocument();
  });

  it("moves focus and selection with the arrow, Home and End keys", () => {
    renderTabs();

    const portfolioTab = screen.getByRole("tab", { name: "Portfolio" });
    const priceTab = screen.getByRole("tab", { name: "Price" });

    portfolioTab.focus();
    fireEvent.keyDown(portfolioTab, { key: "ArrowRight" });

    expect(priceTab).toHaveFocus();
    expect(priceTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("price-slot")).toBeVisible();

    fireEvent.keyDown(priceTab, { key: "Home" });

    expect(portfolioTab).toHaveFocus();
    expect(portfolioTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("portfolio-slot")).toBeVisible();

    fireEvent.keyDown(portfolioTab, { key: "End" });

    expect(priceTab).toHaveFocus();
    expect(priceTab).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(priceTab, { key: "ArrowLeft" });

    expect(portfolioTab).toHaveFocus();
    expect(portfolioTab).toHaveAttribute("aria-selected", "true");
  });
});
