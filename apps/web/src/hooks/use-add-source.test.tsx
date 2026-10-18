import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSources } from "@/hooks";
import { resetSourceStore } from "@/mocks/source-store";
import { useAddSource } from "./use-add-source";

afterEach(async () => {
  await resetSourceStore();
});

const Harness = () => {
  const sources = useSources();
  const add = useAddSource();

  return (
    <div>
      <button
        type="button"
        onClick={() => add.mutate({ kind: "strike", label: "Strike main" })}
      >
        act
      </button>
      <button
        type="button"
        onClick={() => add.mutate({ kind: "strike", label: " strike MAIN " })}
      >
        duplicate
      </button>
      <span data-testid="sources-count">{sources.data?.length ?? -1}</span>
      <span data-testid="sources-labels">
        {sources.data?.map((source) => source.label).join(",")}
      </span>
    </div>
  );
};

const renderHarness = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>,
  );
};

describe("useAddSource", () => {
  it("adds a source and refreshes the list", async () => {
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("3");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("4");
    });

    expect(screen.getByTestId("sources-labels")).toHaveTextContent(
      "Strike main",
    );
  });

  it("refuses a label that differs only in case and padding", async () => {
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("3");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("4");
    });

    fireEvent.click(screen.getByRole("button", { name: "duplicate" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("4");
    });
  });
});
