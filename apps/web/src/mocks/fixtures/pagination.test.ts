import { describe, expect, it } from "vitest";
import { paginateByCursor } from "./pagination";

const items = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

describe("paginateByCursor", () => {
  it("returns the first page forward with no cursor", () => {
    const page = paginateByCursor(items, { limit: 3 });

    expect(page.data).toEqual([0, 1, 2]);
    expect(page.pagination).toEqual({
      nextCursor: "2",
      prevCursor: null,
      hasNextPage: true,
    });
  });

  it("continues forward from a cursor", () => {
    const page = paginateByCursor(items, { cursor: "2", limit: 3 });

    expect(page.data).toEqual([3, 4, 5]);
    expect(page.pagination.nextCursor).toBe("5");
    expect(page.pagination.prevCursor).toBe("3");
  });

  it("marks the last forward page", () => {
    const page = paginateByCursor(items, { cursor: "6", limit: 3 });

    expect(page.data).toEqual([7, 8, 9]);
    expect(page.pagination.hasNextPage).toBe(false);
    expect(page.pagination.nextCursor).toBeNull();
  });

  it("pages backward from the end by default", () => {
    const page = paginateByCursor(items, { limit: 3, direction: "backward" });

    expect(page.data).toEqual([7, 8, 9]);
    expect(page.pagination.nextCursor).toBeNull();
    expect(page.pagination.prevCursor).toBe("7");
  });

  it("pages backward before a cursor", () => {
    const page = paginateByCursor(items, {
      cursor: "7",
      limit: 3,
      direction: "backward",
    });

    expect(page.data).toEqual([4, 5, 6]);
    expect(page.pagination.nextCursor).toBe("6");
    expect(page.pagination.prevCursor).toBe("4");
  });

  it("returns to the same page when a backward page is paged forward", () => {
    const backward = paginateByCursor(items, {
      cursor: "7",
      limit: 3,
      direction: "backward",
    });
    const forward = paginateByCursor(items, {
      cursor: backward.pagination.nextCursor,
      limit: 3,
    });

    expect(backward.data).toEqual([4, 5, 6]);
    expect(forward.data).toEqual([7, 8, 9]);
  });

  it("clamps the limit to the maximum", () => {
    expect(paginateByCursor(items, { limit: 1000 }).data).toHaveLength(10);
  });
});
