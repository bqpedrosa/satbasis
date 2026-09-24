import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIsMobile } from "./use-mobile";

const MOBILE_BREAKPOINT = 768;

const createMatchMedia = () => {
  const listeners = new Set<() => void>();

  const matchMedia = vi.fn((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.delete(listener);
    },
  }));

  const emitChange = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return { matchMedia, emitChange, listenerCount: () => listeners.size };
};

describe("useIsMobile", () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    window.innerWidth = MOBILE_BREAKPOINT;
  });

  afterEach(() => {
    window.innerWidth = originalInnerWidth;
    vi.unstubAllGlobals();
  });

  it("queries the mobile breakpoint", () => {
    const { matchMedia } = createMatchMedia();
    vi.stubGlobal("matchMedia", matchMedia);

    renderHook(() => useIsMobile());

    expect(matchMedia).toHaveBeenCalledWith(
      `(max-width: ${MOBILE_BREAKPOINT - 1}px)`,
    );
  });

  it("returns false at or above the breakpoint", () => {
    vi.stubGlobal("matchMedia", createMatchMedia().matchMedia);
    window.innerWidth = MOBILE_BREAKPOINT;

    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(false);
  });

  it("returns true below the breakpoint", () => {
    vi.stubGlobal("matchMedia", createMatchMedia().matchMedia);
    window.innerWidth = MOBILE_BREAKPOINT - 1;

    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(true);
  });

  it("reacts to a viewport change", () => {
    const media = createMatchMedia();
    vi.stubGlobal("matchMedia", media.matchMedia);
    window.innerWidth = MOBILE_BREAKPOINT;

    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    window.innerWidth = MOBILE_BREAKPOINT - 1;
    act(() => {
      media.emitChange();
    });

    expect(result.current).toBe(true);
  });

  it("removes its listener on unmount", () => {
    const media = createMatchMedia();
    vi.stubGlobal("matchMedia", media.matchMedia);

    const { unmount } = renderHook(() => useIsMobile());
    expect(media.listenerCount()).toBe(1);

    unmount();

    expect(media.listenerCount()).toBe(0);
  });
});
