import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useSourceStatements,
  useSources,
  useStrikeKeySourceIds,
} from "@/hooks";
import { QUERY_KEYS } from "@/lib";
import {
  listSources,
  listStatements,
  listStrikeKeySourceIds,
  saveStatements,
  saveStrikeKey,
} from "@/lib/db";
import { resetSourceStore } from "@/mocks/source-store";
import { useRemoveSource } from "./use-remove-source";

const SECRET = "fake-strike-key-for-tests";

afterEach(async () => {
  await resetSourceStore();
});

const Harness = () => {
  const sources = useSources();
  const keySourceIds = useStrikeKeySourceIds();
  const statements = useSourceStatements("src_strike");
  const remove = useRemoveSource();

  return (
    <div>
      <button type="button" onClick={() => remove.mutate({ id: "src_strike" })}>
        act
      </button>
      <span data-testid="sources-count">{sources.data?.length ?? -1}</span>
      <span data-testid="key-source-ids">
        {(keySourceIds.data ?? []).join(",") || "none"}
      </span>
      <span data-testid="statements-count">
        {statements.status === "settled" ? statements.records.length : -1}
      </span>
    </div>
  );
};

const renderHarness = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 60_000 },
    },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>,
  );

  return queryClient;
};

describe("useRemoveSource", () => {
  it("removes a source and refreshes the list", async () => {
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("3");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("2");
    });

    expect((await listSources()).map((source) => source.id)).not.toContain(
      "src_strike",
    );
  });

  it("invalidates the wallet keys the removal's chain-state delete feeds", async () => {
    const queryClient = renderHarness();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await waitFor(() => {
      expect(screen.getByTestId("sources-count")).toHaveTextContent("3");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: QUERY_KEYS.wallets.all,
      });
    });
  });

  it("drops the removed source from the key presence read", async () => {
    await saveStrikeKey("src_strike", SECRET);
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("key-source-ids")).toHaveTextContent(
        "src_strike",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(async () => {
      expect(await listStrikeKeySourceIds()).toEqual([]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("key-source-ids")).toHaveTextContent("none");
    });
  });

  it("C20 — drops the removed source's statement records from the read", async () => {
    await saveStatements([
      {
        sourceId: "src_strike",
        fileName: "a.csv",
        format: "strike",
        importedAt: 1_700_000_300_000,
        period: null,
        unrecognisedRows: [],
      },
    ]);
    renderHarness();

    await waitFor(() => {
      expect(screen.getByTestId("statements-count")).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: "act" }));

    await waitFor(() => {
      expect(screen.getByTestId("statements-count")).toHaveTextContent("0");
    });
    expect(await listStatements()).toEqual([]);
  });
});
