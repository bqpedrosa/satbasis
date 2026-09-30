import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listSources, removeSource } from "@/lib";
import messages from "../../../../../messages/en.json";
import { resetSourcesStore } from "../../../../lib/sources-store";
import { SourcesScreen } from "./sources-screen";

const failing = vi.hoisted(() => ({ current: false }));

vi.mock("@/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib")>();

  return {
    ...actual,
    listSources: () => {
      if (failing.current) {
        throw new Error("SOURCES_UNAVAILABLE");
      }

      return actual.listSources();
    },
  };
});

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <SourcesScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

const waitForRows = (count: number) =>
  waitFor(() => {
    expect(screen.getAllByTestId("source-row")).toHaveLength(count);
  });

afterEach(() => {
  failing.current = false;
  resetSourcesStore();
});

describe("SourcesScreen", () => {
  it("lists every source", async () => {
    renderScreen();

    await waitForRows(4);
    expect(screen.getByText("Strike")).toBeInTheDocument();
    expect(screen.getByText("Cold storage")).toBeInTheDocument();
  });

  it("explains a failed load and recovers when retried", async () => {
    failing.current = true;
    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("sources-error")).toHaveTextContent(
        "Couldn't load your sources.",
      );
    });

    failing.current = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitForRows(4);
  });

  it("invites a first source when there are none", async () => {
    for (const source of listSources()) {
      removeSource(source.id);
    }

    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("sources-empty")).toHaveTextContent(
        "No sources yet.",
      );
    });
  });

  it("opens the add flow", async () => {
    renderScreen();

    await waitForRows(4);
    fireEvent.click(screen.getByTestId("sources-add"));

    expect(await screen.findByTestId("add-source-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("strike-key-input")).toBeInTheDocument();
  });

  it("removes a source once the removal is confirmed", async () => {
    renderScreen();

    await waitForRows(4);
    fireEvent.click(screen.getAllByTestId("source-remove")[0] as HTMLElement);

    expect(screen.getByTestId("remove-source-revoke")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("remove-source-confirm"));

    await waitForRows(3);
    expect(screen.queryByText("Strike")).not.toBeInTheDocument();
  });
});
