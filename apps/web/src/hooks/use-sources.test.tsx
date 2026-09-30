import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetSourcesStore } from "../lib/sources-store";
import { createQueryWrapper } from "../test/query-wrapper";
import { useSources } from "./use-sources";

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

afterEach(() => {
  failing.current = false;
  resetSourcesStore();
});

describe("useSources", () => {
  it("loads the source list", async () => {
    const { result } = renderHook(() => useSources(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.map((source) => source.kind)).toContain(
      "wallet",
    );
  });

  it("surfaces a failing list", async () => {
    failing.current = true;

    const { result } = renderHook(() => useSources(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });
});
