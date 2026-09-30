import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { resetSourcesStore } from "../lib/sources-store";
import { useAddSource } from "./use-add-source";
import { useSources } from "./use-sources";

afterEach(() => {
  resetSourcesStore();
});

const Harness = () => {
  const sources = useSources();
  const add = useAddSource();

  return (
    <div>
      <button
        type="button"
        onClick={() => add.mutate({ kind: "strike-api", label: "Strike main" })}
      >
        act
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
      expect(screen.getByTestId("sources-count")).toHaveTextContent("4");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("5");
    });

    expect(screen.getByTestId("sources-labels")).toHaveTextContent(
      "Strike main",
    );
  });
});
