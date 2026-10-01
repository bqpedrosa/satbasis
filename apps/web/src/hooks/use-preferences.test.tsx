import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { resetPreferences, setCurrency } from "@/lib";
import { usePreferences } from "./use-preferences";

describe("usePreferences", () => {
  beforeEach(() => {
    resetPreferences();
  });

  it("returns the current preferences", () => {
    const { result } = renderHook(() => usePreferences());

    expect(result.current.currency).toBe("USD");
    expect(result.current.lastBackupAt).toBeNull();
  });

  it("re-renders when the currency changes", () => {
    const { result } = renderHook(() => usePreferences());

    act(() => {
      setCurrency("EUR");
    });

    expect(result.current.currency).toBe("EUR");
  });
});
