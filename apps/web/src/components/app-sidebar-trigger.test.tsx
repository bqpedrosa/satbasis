import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import messages from "../../messages/en.json";
import { AppSidebarTrigger } from "./app-sidebar-trigger";

const renderTrigger = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SidebarProvider>
        <AppSidebarTrigger />
      </SidebarProvider>
    </NextIntlClientProvider>,
  );

describe("AppSidebarTrigger", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the translated toggle", () => {
    renderTrigger();

    expect(
      screen.getByRole("button", { name: "Toggle sidebar" }),
    ).toBeInTheDocument();
  });

  it("toggles the sidebar on click", () => {
    renderTrigger();

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
  });
});
