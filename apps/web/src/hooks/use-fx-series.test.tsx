import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { describe, expect, it } from "vitest";
import { MOCK_FX_SERIES, server } from "@/mocks";
import { createQueryWrapper } from "../test/query-wrapper";
import { useFxSeries } from "./use-fx-series";

describe("useFxSeries", () => {
  it("fetches the fixture FX series", async () => {
    const { result } = renderHook(() => useFxSeries(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(MOCK_FX_SERIES);
  });

  it("yields an undefined series when the fetch fails", async () => {
    server.use(
      http.get(
        "*/api/v1/fx/series",
        () => new HttpResponse(null, { status: 502 }),
      ),
    );

    const { result } = renderHook(() => useFxSeries(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toBeNull();
  });
});
