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

  it("reads from and to beside type, order, page and sourceId", () => {
    navigation.search =
      "type=disposal&order=asc&page=4&sourceId=src_strike&from=2026-03-10&to=2026-03-12";
    const { result, rerender } = renderFilters();

    expect(result.current.from).toBe("2026-03-10");
    expect(result.current.to).toBe("2026-03-12");
    expect(result.current.fromMs).toBe(new Date(2026, 2, 10).getTime());
    expect(result.current.toMs).toBe(new Date(2026, 2, 13).getTime());
    expect(result.current.type).toBe("disposal");
    expect(result.current.sourceId).toBe("src_strike");

    navigation.search = "from=2026-03-29&to=2026-03-29";
    rerender();

    expect(result.current.fromMs).toBe(new Date(2026, 2, 29).getTime());
    expect(result.current.toMs).toBe(new Date(2026, 2, 30).getTime());
  });

  it("writes from and removes the page param, leaving siblings untouched", () => {
    navigation.search = "type=disposal&order=asc&page=4&sourceId=src_strike";
    const { result } = renderFilters();

    act(() => {
      result.current.setFrom("2026-03-10");
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&order=asc&sourceId=src_strike&from=2026-03-10",
      { scroll: false },
    );
  });

  it("writes to and removes the page param, leaving siblings untouched", () => {
    navigation.search = "type=disposal&order=asc&page=4&sourceId=src_strike";
    const { result } = renderFilters();

    act(() => {
      result.current.setTo("2026-03-12");
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&order=asc&sourceId=src_strike&to=2026-03-12",
      { scroll: false },
    );
  });

  it("omits a cleared date and removes the page param", () => {
    navigation.search = "from=2026-03-10&to=2026-03-12&page=4";
    const { result, rerender } = renderFilters();

    act(() => {
      result.current.setFrom(null);
    });

    expect(navigation.replace).toHaveBeenLastCalledWith(
      "/activity?to=2026-03-12",
      { scroll: false },
    );

    rerender();

    act(() => {
      result.current.setTo(null);
    });

    expect(navigation.replace).toHaveBeenLastCalledWith("/activity", {
      scroll: false,
    });
  });

  it("ignores an unparseable or non-existent bound on its own side", () => {
    navigation.search = "from=not-a-date&to=2026-03-12";
    const { result, rerender } = renderFilters();

    expect(result.current.from).toBeNull();
    expect(result.current.fromMs).toBeNull();
    expect(result.current.to).toBe("2026-03-12");
    expect(result.current.toMs).toBe(new Date(2026, 2, 13).getTime());

    navigation.search = "from=2026-02-30&to=2026-03-12";
    rerender();

    expect(result.current.from).toBeNull();
    expect(result.current.fromMs).toBeNull();
    expect(result.current.toMs).toBe(new Date(2026, 2, 13).getTime());

    navigation.search = "from=2026-03-10&to=not-a-date";
    rerender();

    expect(result.current.to).toBeNull();
    expect(result.current.toMs).toBeNull();
    expect(result.current.fromMs).toBe(new Date(2026, 2, 10).getTime());
  });

  it("ignores a non-existent calendar date on its own side", () => {
    navigation.search = "from=2026-03-10&to=2026-02-30";
    const { result } = renderFilters();

    expect(result.current.to).toBeNull();
    expect(result.current.toMs).toBeNull();
    expect(result.current.from).toBe("2026-03-10");
    expect(result.current.fromMs).toBe(new Date(2026, 2, 10).getTime());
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

  it("reads the basis selection beside its siblings, omitted meaning off", () => {
    navigation.search =
      "type=disposal&order=asc&page=4&sourceId=src_strike&basis=noRecordedBasis";
    const { result, rerender } = renderFilters();

    expect(result.current.basis).toBe("noRecordedBasis");
    expect(result.current.type).toBe("disposal");
    expect(result.current.sourceId).toBe("src_strike");
    expect(result.current.page).toBe(4);

    navigation.search = "type=disposal&order=asc&page=4";
    rerender();

    expect(result.current.basis).toBeNull();
    expect(result.current.type).toBe("disposal");
    expect(result.current.page).toBe(4);
  });

  it("writes the basis selection and removes the page param, leaving siblings untouched", () => {
    navigation.search = "type=disposal&order=asc&page=4&sourceId=src_strike";
    const { result } = renderFilters();

    act(() => {
      result.current.setBasis("noRecordedBasis");
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&order=asc&sourceId=src_strike&basis=noRecordedBasis",
      { scroll: false },
    );
  });

  it("omits a cleared basis selection and removes the page param", () => {
    navigation.search = "basis=noRecordedBasis&page=4";
    const { result } = renderFilters();

    act(() => {
      result.current.setBasis(null);
    });

    expect(navigation.replace).toHaveBeenCalledWith("/activity", {
      scroll: false,
    });
  });

  it("reads an unrecognised basis value as off on its own side, leaving siblings untouched", () => {
    navigation.search =
      "type=disposal&order=asc&page=4&sourceId=src_strike&from=2026-03-10&basis=bogus";
    const { result } = renderFilters();

    expect(result.current.basis).toBeNull();
    expect(result.current.type).toBe("disposal");
    expect(result.current.order).toBe("asc");
    expect(result.current.page).toBe(4);
    expect(result.current.sourceId).toBe("src_strike");
    expect(result.current.from).toBe("2026-03-10");
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});
