import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { forgetPersistenceRequest, hasAskedForPersistence } from "@/lib";
import { createQueryWrapper } from "../test/query-wrapper";
import { useInvalidateLedger } from "./use-invalidate-ledger";

describe("useInvalidateLedger", () => {
  it("invalidates the ledger feed after a write", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useInvalidateLedger(), { wrapper });

    await act(async () => {
      await result.current();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("asks the browser to persist storage on the same write", async () => {
    forgetPersistenceRequest();

    const { result } = renderHook(() => useInvalidateLedger(), {
      wrapper: createQueryWrapper(),
    });

    expect(hasAskedForPersistence()).toBe(false);

    await act(async () => {
      await result.current();
    });

    expect(hasAskedForPersistence()).toBe(true);
  });
});
