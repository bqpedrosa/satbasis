import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useSources } from "@/hooks";
import { listSources } from "@/lib/sources-store";
import { resetSourceStore } from "@/mocks/source-store";
import { useRemoveSource } from "./use-remove-source";

afterEach(async () => {
  await resetSourceStore();
});

const Harness = () => {
  const sources = useSources();
  const remove = useRemoveSource();

  return (
    <div>
      <button type="button" onClick={() => remove.mutate({ id: "src_strike" })}>
        act
      </button>
      <span data-testid="sources-count">{sources.data?.length ?? -1}</span>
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

describe("useRemoveSource", () => {
  it("removes a source and refreshes the list", async () => {
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("4");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("3");
    });

    expect((await listSources()).map((source) => source.id)).not.toContain(
      "src_strike",
    );
  });
});
