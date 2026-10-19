import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { usePortfolio } from "./use-portfolio";

describe("usePortfolio", () => {
  it("asks for the snapshot in the currency it was given", async () => {
    const { result } = renderHook(() => usePortfolio("USD"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.currency).toBe("USD");
  });

  it("keeps a second currency on its own query", async () => {
    const { result } = renderHook(() => usePortfolio("EUR"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.currency).toBe("EUR");
  });
});
