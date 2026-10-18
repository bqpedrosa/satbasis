import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { saveStrikeKey } from "@/lib/db";
import { resetSourceStore } from "@/mocks/source-store";
import { createQueryWrapper } from "../test/query-wrapper";
import { useStrikeKeySourceIds } from "./use-strike-key-source-ids";

const SECRET = "fake-strike-key-for-tests";

afterEach(async () => {
  await resetSourceStore();
});

describe("useStrikeKeySourceIds", () => {
  it("returns the ids of the sources that hold a stored key", async () => {
    await saveStrikeKey("src_strike", SECRET);

    const { result } = renderHook(() => useStrikeKeySourceIds(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(["src_strike"]);
  });

  it("reports an empty set when no key is stored", async () => {
    const { result } = renderHook(() => useStrikeKeySourceIds(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual([]);
  });

  it("carries no key value", async () => {
    await saveStrikeKey("src_strike", SECRET);

    const { result } = renderHook(() => useStrikeKeySourceIds(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(JSON.stringify(result.current.data)).not.toContain(SECRET);
  });
});
