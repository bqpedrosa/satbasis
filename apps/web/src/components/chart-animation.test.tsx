import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChartAnimation } from "./chart-animation";

type ResizeCallback = (
  entries: readonly { contentRect: { width: number; height: number } }[],
) => void;

type ObserverRecord = {
  callback: ResizeCallback;
  target: Element | null;
};

const observers: ObserverRecord[] = [];

class ControllableResizeObserver {
  private readonly record: ObserverRecord;

  constructor(callback: ResizeCallback) {
    this.record = { callback, target: null };
    observers.push(this.record);
  }

  observe(node: Element): void {
    this.record.target = node;
  }

  unobserve(): void {}

  disconnect(): void {
    this.record.target = null;
  }
}

const QUIET_MS = 250;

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

type ProbeSignal = {
  points: readonly unknown[];
  range: string;
  currency: string;
};

const renderedFlags: boolean[] = [];

const Probe = ({ signal }: Readonly<{ signal: ProbeSignal }>) => {
  const { containerRef, isAnimationActive } = useChartAnimation(signal);
  renderedFlags.push(isAnimationActive);

  return (
    <div ref={containerRef} data-testid="chart-wrapper">
      <p data-testid="animation-flag">
        {isAnimationActive ? "active" : "inactive"}
      </p>
    </div>
  );
};

const defaultSignal = (): ProbeSignal => ({
  points: [1, 2, 3],
  range: "7D",
  currency: "USD",
});

const renderProbe = (reducedMotion: boolean, signal = defaultSignal()) => {
  renderedFlags.length = 0;
  stubMatchMedia(reducedMotion);
  vi.stubGlobal("ResizeObserver", ControllableResizeObserver);

  return render(<Probe signal={signal} />);
};

const flag = (): string =>
  screen.getByTestId("animation-flag").textContent ?? "";

const wrapperWidth = (): string =>
  screen.getByTestId("chart-wrapper").style.width;

const wrapperHeight = (): string =>
  screen.getByTestId("chart-wrapper").style.height;

const dispatchTo = (target: Element, width: number, height: number): void => {
  const record = observers.find((observer) => observer.target === target);
  act(() => {
    record?.callback([{ contentRect: { width, height } }]);
  });
};

const reportSize = (width: number, height: number): void => {
  dispatchTo(screen.getByTestId("chart-wrapper"), width, height);
};

const advanceBy = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const seedProbe = (reducedMotion: boolean, signal?: ProbeSignal) => {
  const rendered = renderProbe(reducedMotion, signal);
  reportSize(800, 256);
  return rendered;
};

const resizeTo = (width: number): void => {
  reportSize(width, 256);
  expect(flag()).toBe("inactive");
  expect(wrapperWidth()).toBe("");
  expect(wrapperHeight()).toBe("");
};

describe("useChartAnimation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    observers.length = 0;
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
    expect(wrapperWidth()).toBe("");
    expect(wrapperHeight()).toBe("");

    reportSize(800, 256);

    expect(flag()).toBe("active");
    expect(wrapperWidth()).toBe("");
  });

  it("becomes active again after the 250 ms settle with the same signal", () => {
    seedProbe(false);

    resizeTo(700);

    advanceBy(QUIET_MS - 1);

    expect(flag()).toBe("inactive");

    resizeTo(720);

    advanceBy(QUIET_MS - 1);

    expect(flag()).toBe("inactive");
    expect(wrapperWidth()).toBe("");

    advanceBy(1);

    expect(flag()).toBe("active");
    expect(wrapperWidth()).toBe("");
    expect(wrapperHeight()).toBe("");

    advanceBy(5_000);

    expect(flag()).toBe("active");
  });

  it("becomes active again on a points, range or currency change, and not on an unchanged re-render", () => {
    const points = [1, 2, 3];
    const { rerender } = seedProbe(false, {
      points,
      range: "7D",
      currency: "USD",
    });

    resizeTo(700);

    rerender(
      <Probe signal={{ points: [...points], range: "7D", currency: "USD" }} />,
    );

    expect(flag()).toBe("inactive");

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "7D", currency: "USD" }} />,
    );

    expect(flag()).toBe("active");

    resizeTo(900);

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "30D", currency: "USD" }} />,
    );

    expect(flag()).toBe("active");

    resizeTo(1100);

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "30D", currency: "EUR" }} />,
    );

    expect(flag()).toBe("active");
  });

  it("does not re-enable on a fresh points array carrying unchanged point content", () => {
    const points = [
      { timestamp: 1, value: 10 },
      { timestamp: 2, value: 20 },
    ];
    const { rerender } = seedProbe(false, {
      points,
      range: "7D",
      currency: "USD",
    });

    resizeTo(700);

    rerender(
      <Probe
        signal={{
          points: points.map((point) => ({ ...point })),
          range: "7D",
          currency: "USD",
        }}
      />,
    );

    expect(flag()).toBe("inactive");

    rerender(
      <Probe
        signal={{
          points: [
            { timestamp: 1, value: 10 },
            { timestamp: 2, value: 21 },
          ],
          range: "7D",
          currency: "USD",
        }}
      />,
    );

    expect(flag()).toBe("active");

    resizeTo(900);

    rerender(
      <Probe
        signal={{
          points: [
            { timestamp: 1, value: 10 },
            { timestamp: 2, value: 21 },
            { timestamp: 3, value: 30 },
          ],
          range: "7D",
          currency: "USD",
        }}
      />,
    );

    expect(flag()).toBe("active");
  });

  it("is inactive under a reduced-motion preference", () => {
    renderProbe(true);

    expect(renderedFlags[0]).toBe(false);
    expect(flag()).toBe("inactive");

    reportSize(800, 256);
    resizeTo(640);

    advanceBy(QUIET_MS * 4);

    expect(flag()).toBe("inactive");
    expect(wrapperWidth()).toBe("");
    expect(wrapperHeight()).toBe("");
  });
});
