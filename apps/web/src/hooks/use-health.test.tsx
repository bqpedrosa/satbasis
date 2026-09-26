import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MOCK_HEALTH } from "@/mocks";
import { createQueryWrapper } from "../test/query-wrapper";
import { useHealth } from "./use-health";

describe("useHealth", () => {
  it("fetches the health payload", async () => {
    const { result } = renderHook(() => useHealth(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(MOCK_HEALTH);
  });
});
