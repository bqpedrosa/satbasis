import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChartAnimation } from "./chart-animation";

type ResizeCallback = (
  entries: readonly { contentRect: { width: number; height: number } }[],
) => void;

let resizeCallback: ResizeCallback | null = null;

class ControllableResizeObserver {
  constructor(callback: ResizeCallback) {
    resizeCallback = callback;
  }

  observe(): void {}

  unobserve(): void {}

  disconnect(): void {}
}

const SETTLE_MS = 250;

const stubMatchMedia = (matches: boolean): void => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })),
  );
};

const renderedFlags: boolean[] = [];

const Probe = () => {
  const { containerRef, isAnimationActive } = useChartAnimation();
  renderedFlags.push(isAnimationActive);

  return (
    <div ref={containerRef}>
      <p data-testid="animation-flag">
        {isAnimationActive ? "active" : "inactive"}
      </p>
    </div>
  );
};

const renderProbe = (reducedMotion: boolean) => {
  renderedFlags.length = 0;
  stubMatchMedia(reducedMotion);
  vi.stubGlobal("ResizeObserver", ControllableResizeObserver);

  return render(<Probe />);
};

const flag = (): string =>
  screen.getByTestId("animation-flag").textContent ?? "";

const reportSize = (width: number, height: number): void => {
  act(() => {
    resizeCallback?.([{ contentRect: { width, height } }]);
  });
};

const advancePastSettle = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe("useChartAnimation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resizeCallback = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is active on mount when motion is allowed", () => {
    renderProbe(false);

    expect(flag()).toBe("active");

    reportSize(800, 256);

    expect(flag()).toBe("active");
  });

  it("is inactive while the container is resizing and active again after the settle debounce", () => {
    renderProbe(false);
    reportSize(800, 256);

    reportSize(640, 256);

    expect(flag()).toBe("inactive");

    advancePastSettle(SETTLE_MS - 1);

    expect(flag()).toBe("inactive");

    reportSize(560, 256);

    expect(flag()).toBe("inactive");

    advancePastSettle(SETTLE_MS - 1);

    expect(flag()).toBe("inactive");

    advancePastSettle(1);

    expect(flag()).toBe("active");
  });

  it("is inactive under a reduced-motion preference", () => {
    renderProbe(true);

    expect(renderedFlags[0]).toBe(false);
    expect(flag()).toBe("inactive");

    reportSize(800, 256);
    reportSize(640, 256);
    advancePastSettle(SETTLE_MS * 4);

    expect(flag()).toBe("inactive");
  });
});
