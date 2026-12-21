import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { MobileBottomNav } from "./mobile-bottom-nav";

const pathname = vi.hoisted(() => ({ current: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const renderBottomNav = (current: string) => {
  pathname.current = current;

  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MobileBottomNav />
    </NextIntlClientProvider>,
  );
};

const expectOnlyActiveLink = (activeName: string) => {
  const nav = screen.getByRole("navigation");
  const links = within(nav).getAllByRole("link");

  for (const link of links) {
    if (link.textContent === activeName) {
      expect(link).toHaveAttribute("aria-current", "page");
    } else {
      expect(link).not.toHaveAttribute("aria-current");
    }
  }
};

describe("MobileBottomNav", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders one nav with the four destinations in order and marks only the matching route active", () => {
    renderBottomNav("/");

    const nav = screen.getByRole("navigation");
    const links = within(nav).getAllByRole("link");

    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    expect(links.map((link) => link.textContent)).toEqual([
      "Home",
      "Activity",
      "Sources",
      "Settings",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/activity",
      "/sources",
      "/settings",
    ]);
    expectOnlyActiveLink("Home");
  });

  it("marks the destination of a nested route active by prefix", () => {
    renderBottomNav("/activity/evt_1");

    expectOnlyActiveLink("Activity");
  });

  it("marks only the matching destination on a sibling route", () => {
    renderBottomNav("/settings");

    expectOnlyActiveLink("Settings");
  });
});
