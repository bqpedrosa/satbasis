import { render, screen } from "@testing-library/react";
import { makeDemoSource } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { SourceList } from "./source-list";

const renderList = (onRemove = vi.fn()) => {
  const sources = [
    makeDemoSource(),
    makeDemoSource({
      id: "src_cold",
      kind: "wallet",
      label: "Cold storage",
    }),
    makeDemoSource({
      id: "src_passport",
      kind: "wallet",
      label: "Passport",
      status: "error",
      lastSyncedAt: null,
      lastError: "The node dropped the connection after 40 addresses.",
    }),
  ];

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SourceList sources={sources} onRemove={onRemove} />
    </NextIntlClientProvider>,
  );

  return { sources, onRemove };
};

describe("SourceList", () => {
  it("names every field of a source", () => {
    renderList();

    expect(screen.getAllByTestId("source-row")).toHaveLength(3);
    expect(
      screen.getByRole("columnheader", { name: "Source" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Type" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Last synced" }),
    ).toBeInTheDocument();
  });

  it("labels each source with its kind and status", () => {
    renderList();

    expect(screen.getByText("Strike API key")).toBeInTheDocument();
    expect(screen.getAllByText("Wallet descriptor")).toHaveLength(2);
    expect(screen.getAllByText("Active")).toHaveLength(2);
    expect(screen.getByText("Error")).toBeInTheDocument();
  });

  it("shows a source that never synced and its last error", () => {
    renderList();

    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByTestId("source-error")).toHaveTextContent(
      "The node dropped the connection after 40 addresses.",
    );
  });

  it("reports the source a removal was requested for", () => {
    const { sources, onRemove } = renderList();

    screen.getAllByTestId("source-remove")[1]?.click();

    expect(onRemove).toHaveBeenCalledWith(sources[1]);
  });
});
