import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { usePriceSeries } from "./use-price-series";

describe("usePriceSeries", () => {
  it("loads the whole series once", async () => {
    const { result } = renderHook(() => usePriceSeries("USD"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.currency).toBe("USD");
    expect(result.current.data?.points).toHaveLength(60);
  });
});
