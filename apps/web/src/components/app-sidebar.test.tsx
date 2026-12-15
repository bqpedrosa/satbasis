import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MouseEventHandler, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import messages from "../../messages/en.json";
import { AppSidebar } from "./app-sidebar";
import { AppSidebarTrigger } from "./app-sidebar-trigger";

const pathname = vi.hoisted(() => ({ current: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: ReactNode;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));

const renderSidebar = (withTrigger = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <TooltipProvider>
        <SidebarProvider>
          {withTrigger ? <AppSidebarTrigger /> : null}
          <AppSidebar />
        </SidebarProvider>
      </TooltipProvider>
    </NextIntlClientProvider>,
  );

const renderMobileSidebarOpen = () => {
  Object.defineProperty(window, "innerWidth", {
    value: 375,
    configurable: true,
  });
  renderSidebar(true);
  fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
};

const mobileSheet = () => document.querySelector('[data-mobile="true"]');

describe("AppSidebar", () => {
  beforeEach(() => {
    pathname.current = "/";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, "innerWidth", {
      value: 1024,
      configurable: true,
    });
  });

  it("renders the four navigation links", () => {
    pathname.current = "/activity";
    renderSidebar();

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      "/activity",
    );
    expect(screen.getByRole("link", { name: "Sources" })).toHaveAttribute(
      "href",
      "/sources",
    );
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("renders no toggle button in the sidebar header while brand and links still render", () => {
    renderSidebar();

    expect(
      screen.queryByRole("button", { name: "Toggle sidebar" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("zk-sats")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("renders the brand on the home route", () => {
    renderSidebar();

    expect(screen.getByText("zk-sats")).toBeInTheDocument();
  });

  it("closes the mobile sidebar when a nav item is chosen", () => {
    renderMobileSidebarOpen();

    expect(mobileSheet()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Activity" }));
    expect(mobileSheet()).not.toBeInTheDocument();
  });

  it("shows a close button at the top right on mobile", () => {
    renderSidebar();
    expect(
      screen.queryByRole("button", { name: "Close sidebar" }),
    ).not.toBeInTheDocument();
    cleanup();

    renderMobileSidebarOpen();
    const closeButton = screen.getByRole("button", {
      name: "Close sidebar",
    });
    expect(closeButton).toBeInTheDocument();
    expect(mobileSheet()).toBeInTheDocument();

    fireEvent.click(closeButton);
    expect(mobileSheet()).not.toBeInTheDocument();
    expect(pathname.current).toBe("/");
  });
});
