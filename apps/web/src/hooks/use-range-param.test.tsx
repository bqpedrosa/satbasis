import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRangeParam } from "./use-range-param";

const navigation = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: "/",
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => navigation.searchParams,
}));

describe("useRangeParam", () => {
  beforeEach(() => {
    navigation.replace.mockReset();
    navigation.pathname = "/";
    navigation.searchParams = new URLSearchParams();
  });

  it("reads a valid range from the URL", () => {
    navigation.searchParams = new URLSearchParams("range=1W");

    const { result } = renderHook(() => useRangeParam());

    expect(result.current[0]).toBe("1W");
  });

  it("defaults to ALL when the parameter is absent", () => {
    const { result } = renderHook(() => useRangeParam());

    expect(result.current[0]).toBe("ALL");
  });

  it("falls back to ALL for an unknown value", () => {
    navigation.searchParams = new URLSearchParams("range=99Y");

    const { result } = renderHook(() => useRangeParam());

    expect(result.current[0]).toBe("ALL");
  });

  it("writes the range to the URL", () => {
    const { result } = renderHook(() => useRangeParam());

    act(() => {
      result.current[1]("1M");
    });

    expect(navigation.replace).toHaveBeenCalledWith("/?range=1M", {
      scroll: false,
    });
  });

  it("omits the parameter for the default range", () => {
    navigation.searchParams = new URLSearchParams("range=1M");

    const { result } = renderHook(() => useRangeParam());

    act(() => {
      result.current[1]("ALL");
    });

    expect(navigation.replace).toHaveBeenCalledWith("/", { scroll: false });
  });

  it("preserves unrelated query parameters", () => {
    navigation.searchParams = new URLSearchParams("foo=bar");

    const { result } = renderHook(() => useRangeParam());

    act(() => {
      result.current[1]("1Y");
    });

    expect(navigation.replace).toHaveBeenCalledWith("/?foo=bar&range=1Y", {
      scroll: false,
    });
  });
});
