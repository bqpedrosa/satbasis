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

const frozen = (): string => screen.getByTestId("chart-wrapper").style.width;

const frozenHeight = (): string =>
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

const reportParentSize = (width: number, height: number): void => {
  const wrapper = screen.getByTestId("chart-wrapper");
  if (wrapper.parentElement !== null) {
    dispatchTo(wrapper.parentElement, width, height);
  }
};

const advanceBy = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const seedProbe = (reducedMotion: boolean, signal?: ProbeSignal) => {
  const rendered = renderProbe(reducedMotion, signal);
  reportParentSize(1000, 256);
  reportSize(800, 256);
  return rendered;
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
    expect(frozen()).toBe("");

    reportSize(800, 256);

    expect(flag()).toBe("active");
    expect(frozen()).toBe("");
  });

  it("stays inactive after the settle until a data change", () => {
    const points = [1, 2, 3];
    const { rerender } = seedProbe(false, {
      points,
      range: "7D",
      currency: "USD",
    });

    reportParentSize(900, 256);
    reportSize(700, 256);

    expect(flag()).toBe("inactive");
    expect(frozen()).toBe("800px");
    expect(frozenHeight()).toBe("");

    advanceBy(QUIET_MS - 1);

    expect(flag()).toBe("inactive");

    advanceBy(1);

    expect(flag()).toBe("inactive");
    expect(frozen()).toBe("");

    reportSize(880, 256);

    expect(flag()).toBe("inactive");
    expect(frozen()).toBe("");

    advanceBy(5_000);

    expect(flag()).toBe("inactive");

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "7D", currency: "USD" }} />,
    );

    expect(flag()).toBe("active");
  });

  it("becomes active again on a points, range or currency change, and not on an unchanged re-render", () => {
    const points = [1, 2, 3];
    const { rerender } = seedProbe(false, {
      points,
      range: "7D",
      currency: "USD",
    });

    const burstToSettled = (
      parentWidth: number,
      burstWidth: number,
      settledWidth: number,
    ): void => {
      reportParentSize(parentWidth, 256);
      reportSize(burstWidth, 256);
      expect(flag()).toBe("inactive");
      expect(frozenHeight()).toBe("");
      advanceBy(QUIET_MS);
      expect(frozen()).toBe("");
      reportSize(settledWidth, 256);
      expect(flag()).toBe("inactive");
    };

    burstToSettled(900, 700, 880);

    rerender(
      <Probe signal={{ points: [...points], range: "7D", currency: "USD" }} />,
    );

    expect(flag()).toBe("inactive");

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "7D", currency: "USD" }} />,
    );

    expect(flag()).toBe("active");

    burstToSettled(1100, 990, 1080);

    rerender(
      <Probe signal={{ points: [4, 5, 6], range: "30D", currency: "USD" }} />,
    );

    expect(flag()).toBe("active");

    burstToSettled(1300, 1190, 1280);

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

    const burstToSettled = (
      parentWidth: number,
      burstWidth: number,
      settledWidth: number,
    ): void => {
      reportParentSize(parentWidth, 256);
      reportSize(burstWidth, 256);
      expect(flag()).toBe("inactive");
      advanceBy(QUIET_MS);
      expect(frozen()).toBe("");
      reportSize(settledWidth, 256);
      expect(flag()).toBe("inactive");
    };

    burstToSettled(900, 700, 880);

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

    burstToSettled(1100, 990, 1080);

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

  it("freezes at the pre-burst width during a burst and releases once to the settled size without re-freezing on the release entry", () => {
    seedProbe(false);

    reportParentSize(950, 256);
    reportSize(640, 256);

    expect(flag()).toBe("inactive");
    expect(frozen()).toBe("800px");
    expect(frozenHeight()).toBe("");

    advanceBy(QUIET_MS - 10);
    reportParentSize(920, 256);
    advanceBy(QUIET_MS - 10);

    expect(frozen()).toBe("800px");

    reportParentSize(880, 256);
    advanceBy(QUIET_MS - 1);

    expect(frozen()).toBe("800px");

    advanceBy(1);

    expect(frozen()).toBe("");
    expect(flag()).toBe("inactive");

    reportSize(860, 256);

    expect(frozen()).toBe("");
    expect(flag()).toBe("inactive");

    reportParentSize(1200, 256);
    reportSize(1000, 256);

    expect(frozen()).toBe("860px");
    expect(flag()).toBe("inactive");

    advanceBy(QUIET_MS);
    reportSize(1180, 256);

    expect(frozen()).toBe("");
    expect(flag()).toBe("inactive");
  });

  it("releases without a release entry when the parent width is unchanged", () => {
    seedProbe(false);

    reportSize(800, 320);

    expect(flag()).toBe("inactive");
    expect(frozen()).toBe("800px");
    expect(frozenHeight()).toBe("");

    advanceBy(QUIET_MS);

    expect(frozen()).toBe("");
    expect(flag()).toBe("inactive");

    reportParentSize(900, 256);
    reportSize(700, 320);

    expect(frozen()).toBe("800px");
    expect(frozenHeight()).toBe("");
    expect(flag()).toBe("inactive");

    advanceBy(QUIET_MS);
    reportSize(880, 320);

    expect(frozen()).toBe("");
  });

  it("is inactive under a reduced-motion preference", () => {
    renderProbe(true);

    expect(renderedFlags[0]).toBe(false);
    expect(flag()).toBe("inactive");

    reportParentSize(1000, 256);
    reportSize(800, 256);
    reportSize(640, 256);

    expect(frozen()).toBe("800px");
    expect(frozenHeight()).toBe("");

    advanceBy(QUIET_MS * 4);

    expect(flag()).toBe("inactive");
  });
});
