import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useActivityFilters } from "./use-activity-filters";

const navigation = vi.hoisted(() => ({
  search: "",
  replace: vi.fn<(url: string, options: { scroll: boolean }) => void>(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/activity",
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const renderFilters = () => renderHook(() => useActivityFilters());

beforeEach(() => {
  vi.clearAllMocks();
  navigation.search = "";
  navigation.replace.mockImplementation((url) => {
    navigation.search = url.split("?")[1] ?? "";
  });
});

describe("useActivityFilters page", () => {
  it("omits the page param for the first page and writes later pages", () => {
    navigation.search = "type=disposal";
    const { result } = renderFilters();

    expect(result.current.page).toBe(1);

    act(() => {
      result.current.setPage(3);
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&page=3",
      { scroll: false },
    );

    act(() => {
      result.current.setPage(1);
    });

    expect(navigation.replace).toHaveBeenLastCalledWith(
      "/activity?type=disposal",
      { scroll: false },
    );
  });

  it("reads the page param beside type and order", () => {
    navigation.search = "type=disposal&order=asc&page=4";
    const { result } = renderFilters();

    expect(result.current.type).toBe("disposal");
    expect(result.current.order).toBe("asc");
    expect(result.current.page).toBe(4);
  });

  it("removes the page param when the type changes", () => {
    navigation.search = "order=asc&page=4";
    const { result } = renderFilters();

    act(() => {
      result.current.setType("disposal");
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?order=asc&type=disposal",
      { scroll: false },
    );
  });

  it("reads the sourceId param beside type, order and page", () => {
    navigation.search = "type=disposal&order=asc&page=4&sourceId=src_strike";
    const { result } = renderFilters();

    expect(result.current.sourceId).toBe("src_strike");
    expect(result.current.type).toBe("disposal");
    expect(result.current.order).toBe("asc");
    expect(result.current.page).toBe(4);
  });

  it("writes sourceId and removes the page param on a source change", () => {
    navigation.search = "type=disposal&order=asc&page=4";
    const { result } = renderFilters();

    act(() => {
      result.current.setSourceId("src_strike");
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&order=asc&sourceId=src_strike",
      { scroll: false },
    );
  });

  it("omits sourceId for all sources and removes the page param", () => {
    navigation.search = "type=disposal&sourceId=src_strike&page=4";
    const { result } = renderFilters();

    act(() => {
      result.current.setSourceId(null);
    });

    expect(navigation.replace).toHaveBeenCalledWith("/activity?type=disposal", {
      scroll: false,
    });
  });

  it("removes the page param when the order is toggled", () => {
    navigation.search = "page=4";
    const { result } = renderFilters();

    act(() => {
      result.current.toggleOrder();
    });

    expect(navigation.replace).toHaveBeenCalledWith("/activity?order=asc", {
      scroll: false,
    });
  });
});
