import { appendFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import type { AcquisitionEvent } from "@zk-sats/core";
import { seedLedgerRows, seedPreferences } from "./ledger-helpers";

const PROFILE_ENABLED = process.env.HOME_SIDEBAR_TOGGLE_PROFILE === "1";
const TOGGLE_COUNT = 10;
const SEEDED_ACQUISITIONS = 120;
const SEEDED_PRICE_POINTS = 731;
const WINDOW_MS = 3_000;
const REST_MS = 400;

type ChartSample = {
  dHash: number;
  dLength: number;
  containerWidth: number;
  svgWidth: number;
};

type FrameSample = {
  t: number;
  gapWidth: number;
  charts: ChartSample[];
};

type ResizeSample = {
  t: number;
  chart: number;
  width: number;
};

type LongTaskSample = {
  t: number;
  duration: number;
};

type ProfileData = {
  startedAt: number;
  frames: FrameSample[];
  resizes: ResizeSample[];
  mutationTimesPerChart: number[][];
  longTasks: LongTaskSample[];
};

type ChartProfileWindow = Window & {
  __toggleProfile?: ProfileData & { stop: () => void };
};

const installProfile = (): void => {
  const profileWindow = window as ChartProfileWindow;
  profileWindow.__toggleProfile?.stop();

  const charts = Array.from(document.querySelectorAll('[data-slot="chart"]'));
  const gap = document.querySelector('[data-slot="sidebar-gap"]');
  const hashOf = (value: string): number => {
    let hash = 5381;
    for (let index = 0; index < value.length; index += 1) {
      hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0;
    }
    return hash;
  };

  const data: ProfileData & { stop: () => void } = {
    startedAt: performance.now(),
    frames: [],
    resizes: [],
    mutationTimesPerChart: charts.map(() => []),
    longTasks: [],
    stop: () => undefined,
  };

  let stopped = false;
  const frameLoop = () => {
    if (stopped) {
      return;
    }
    data.frames.push({
      t: performance.now(),
      gapWidth: gap?.getBoundingClientRect().width ?? -1,
      charts: charts.map((chart) => {
        const path = chart.querySelector(".recharts-area-curve");
        const d = path?.getAttribute("d") ?? "";
        return {
          dHash: hashOf(d),
          dLength: d.length,
          containerWidth: chart.getBoundingClientRect().width,
          svgWidth:
            chart.querySelector("svg")?.getBoundingClientRect().width ?? -1,
        };
      }),
    });
    requestAnimationFrame(frameLoop);
  };

  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      data.resizes.push({
        t: performance.now(),
        chart: charts.indexOf(entry.target),
        width: entry.contentRect.width,
      });
    }
  });
  for (const chart of charts) {
    resizeObserver.observe(chart);
  }

  const mutationObservers: MutationObserver[] = [];
  for (const [index, chart] of charts.entries()) {
    const mutationObserver = new MutationObserver((records) => {
      for (const _record of records) {
        data.mutationTimesPerChart[index]?.push(performance.now());
      }
    });
    mutationObserver.observe(chart, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    mutationObservers.push(mutationObserver);
  }

  let longTaskObserver: PerformanceObserver | null = null;
  try {
    longTaskObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        data.longTasks.push({ t: entry.startTime, duration: entry.duration });
      }
    });
    longTaskObserver.observe({ type: "longtask", buffered: true });
  } catch {
    longTaskObserver = null;
  }

  data.stop = () => {
    stopped = true;
    resizeObserver.disconnect();
    for (const observer of mutationObservers) {
      observer.disconnect();
    }
    longTaskObserver?.disconnect();
  };

  profileWindow.__toggleProfile = data;
  requestAnimationFrame(frameLoop);
};

const readProfile = (): ProfileData | null => {
  const profileWindow = window as ChartProfileWindow;
  const profile = profileWindow.__toggleProfile;
  if (!profile) {
    return null;
  }
  profile.stop();
  return {
    startedAt: profile.startedAt,
    frames: profile.frames,
    resizes: profile.resizes,
    mutationTimesPerChart: profile.mutationTimesPerChart,
    longTasks: profile.longTasks,
  };
};

type PerChartMetric = {
  pathChanges: number;
  pathChangesAfterSettle: number;
  pathLastChangeMs: number;
  postSettleChangeTimesMs: number[];
  resizeEvents: number;
  mutationCount: number;
  maxSizeMismatchPx: number;
  settledPathLength: number;
};

type ToggleMetric = {
  direction: string;
  transitionFrames: number;
  maxFrameGapMs: number;
  framesOver34Ms: number;
  framesOver50Ms: number;
  longTaskCount: number;
  longTaskMaxMs: number;
  longTaskTotalMs: number;
  resizeEventsPerChart: number[];
  pathChanges: number;
  pathChangesAfterSettle: number;
  pathLastChangeMs: number;
  pathDistinctStates: number;
  mutationCount: number;
  maxSizeMismatchPx: number;
  settledAfterMs: number;
  perChart: PerChartMetric[];
  settleFlipDeltaMs: number;
};

const median = (values: readonly number[]): number => {
  if (values.length === 0) {
    return -1;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const inWindow = (t: number, start: number, end: number): boolean =>
  t >= start && t <= end;

const summariseToggle = (
  profile: ProfileData,
  direction: string,
): ToggleMetric => {
  const frames = profile.frames;
  const initialGap = frames[0]?.gapWidth ?? -1;
  const firstMoved = frames.find((frame) => frame.gapWidth !== initialGap);
  const t0 = firstMoved?.t ?? profile.startedAt;
  const transitionEnd = t0 + 250;
  const windowEnd = t0 + WINDOW_MS;

  const transitionFrames = frames.filter((frame) =>
    inWindow(frame.t, t0, transitionEnd),
  );
  const gaps: number[] = [];
  for (let index = 1; index < frames.length; index += 1) {
    const previous = frames[index - 1];
    const current = frames[index];
    if (inWindow(current.t, t0, transitionEnd) && current.t <= windowEnd) {
      gaps.push(current.t - previous.t);
    }
  }

  const longTasks = profile.longTasks.filter((task) =>
    inWindow(task.t, t0, windowEnd),
  );
  const resizesPerChart = [0, 1].map(
    (chart) =>
      profile.resizes.filter(
        (resize) => resize.chart === chart && inWindow(resize.t, t0, t0 + 600),
      ).length,
  );

  let pathChanges = 0;
  let pathChangesAfterSettle = 0;
  let pathLastChangeMs = -1;
  const distinct = new Set<string>();
  let previousKey = "";
  for (const frame of frames) {
    const key = frame.charts
      .map((chart) => `${chart.dHash}:${chart.dLength}`)
      .join("|");
    distinct.add(key);
    if (key !== previousKey && previousKey !== "") {
      if (inWindow(frame.t, t0, windowEnd)) {
        pathChanges += 1;
        pathLastChangeMs = frame.t - t0;
        if (frame.t > t0 + 300) {
          pathChangesAfterSettle += 1;
        }
      }
    }
    previousKey = key;
  }

  const maxSizeMismatchPx = Math.max(
    0,
    ...frames
      .filter((frame) => inWindow(frame.t, t0, t0 + 400))
      .flatMap((frame) =>
        frame.charts.map((chart) =>
          Math.abs(chart.containerWidth - chart.svgWidth),
        ),
      ),
  );

  const perChart: PerChartMetric[] = frames[0].charts.map((_chart, index) => {
    let changes = 0;
    let afterSettle = 0;
    let lastChange = -1;
    const postSettleTimes: number[] = [];
    let previous = "";
    for (const frame of frames) {
      const sample = frame.charts[index];
      const key = `${sample?.dHash ?? 0}:${sample?.dLength ?? 0}`;
      if (
        key !== previous &&
        previous !== "" &&
        inWindow(frame.t, t0, windowEnd)
      ) {
        changes += 1;
        lastChange = frame.t - t0;
        if (frame.t > t0 + 300) {
          afterSettle += 1;
          postSettleTimes.push(Math.round(frame.t - t0));
        }
      }
      previous = key;
    }
    return {
      pathChanges: changes,
      pathChangesAfterSettle: afterSettle,
      pathLastChangeMs: lastChange,
      postSettleChangeTimesMs: postSettleTimes,
      resizeEvents: resizesPerChart[index] ?? 0,
      mutationCount: (profile.mutationTimesPerChart[index] ?? []).filter((t) =>
        inWindow(t, t0, windowEnd),
      ).length,
      maxSizeMismatchPx: Math.max(
        0,
        ...frames
          .filter((frame) => inWindow(frame.t, t0, t0 + 400))
          .map((frame) =>
            Math.abs(
              (frame.charts[index]?.containerWidth ?? 0) -
                (frame.charts[index]?.svgWidth ?? 0),
            ),
          ),
      ),
      settledPathLength: frames.at(-1)?.charts[index]?.dLength ?? -1,
    };
  });
  const lastPostSettle = perChart.map(
    (chart) => chart.postSettleChangeTimesMs.at(-1) ?? -1,
  );
  const settleFlipDeltaMs =
    lastPostSettle[0] !== undefined &&
    lastPostSettle[1] !== undefined &&
    lastPostSettle[0] >= 0 &&
    lastPostSettle[1] >= 0
      ? Math.abs(lastPostSettle[0] - lastPostSettle[1])
      : -1;

  const settledFrame = [...frames]
    .reverse()
    .find((frame) => frame.gapWidth !== initialGap);

  return {
    direction,
    transitionFrames: transitionFrames.length,
    maxFrameGapMs: Math.max(0, ...gaps),
    framesOver34Ms: gaps.filter((gap) => gap > 34).length,
    framesOver50Ms: gaps.filter((gap) => gap > 50).length,
    longTaskCount: longTasks.length,
    longTaskMaxMs: Math.max(0, ...longTasks.map((task) => task.duration)),
    longTaskTotalMs: longTasks.reduce((sum, task) => sum + task.duration, 0),
    resizeEventsPerChart: resizesPerChart,
    pathChanges,
    pathChangesAfterSettle,
    pathLastChangeMs,
    pathDistinctStates: distinct.size,
    mutationCount: profile.mutationTimesPerChart
      .flat()
      .filter((t) => inWindow(t, t0, windowEnd)).length,
    maxSizeMismatchPx,
    settledAfterMs: settledFrame ? settledFrame.t - t0 : -1,
    perChart,
    settleFlipDeltaMs,
  };
};

const acquisition = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

const runProfile = async (
  page: Page,
  condition: string,
): Promise<ToggleMetric[]> => {
  test.skip(
    !PROFILE_ENABLED,
    "set HOME_SIDEBAR_TOGGLE_PROFILE=1 to run the profile",
  );

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("requestfailed", (request) => {
    failedRequests.push(`${request.method()} ${request.url()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });

  await page.setViewportSize({ width: 1440, height: 1600 });
  await seedPreferences(page, { currency: "USD", lastBackupAt: null });
  const events = Array.from({ length: SEEDED_ACQUISITIONS }, (_unused, i) =>
    acquisition(
      `evt_${i}`,
      Date.UTC(2023, 0, 7) + i * 7 * 86_400_000,
      250_000,
      10_000 + i,
    ),
  );
  const prices = [
    {
      currency: "USD",
      points: Array.from({ length: SEEDED_PRICE_POINTS }, (_unused, i) => ({
        timestamp: Date.UTC(2023, 0, 1) + i * 86_400_000,
        price: Math.round(40_000 + 12_000 * Math.sin(i / 37)),
      })),
      fetchedAt: Date.now(),
      spotTimestamp:
        Date.UTC(2023, 0, 1) + (SEEDED_PRICE_POINTS - 1) * 86_400_000,
    },
  ];
  await seedLedgerRows(page, { events, prices });

  const areaPaths = page.locator('[data-slot="chart"] .recharts-area-curve');
  await expect(areaPaths).toHaveCount(2);
  const chartBoxes = await page
    .locator('[data-slot="chart"]')
    .evaluateAll((charts) =>
      charts.map((chart) => {
        const box = chart.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, width: box.width };
      }),
    );
  const bothVisible = chartBoxes.every(
    (box) => box.top >= 0 && box.bottom <= 1600,
  );
  await page.waitForTimeout(2_500);

  if (condition === "no-transition") {
    await page.addStyleTag({
      content:
        '[data-slot="sidebar-gap"], [data-slot="sidebar-container"] { transition: none !important; }',
    });
  }

  const sidebar = page.locator('[data-slot="sidebar"][data-state]');
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const metrics: ToggleMetric[] = [];

  for (let index = 0; index < TOGGLE_COUNT; index += 1) {
    const before = await sidebar.getAttribute("data-state");
    await page.evaluate(installProfile);
    await toggle.click();
    await page.waitForTimeout(WINDOW_MS);
    const profile = await page.evaluate(readProfile);
    expect(profile, `profile installed for toggle ${index}`).not.toBeNull();
    if (profile) {
      metrics.push(summariseToggle(profile, before ?? "unknown"));
    }
    await page.waitForTimeout(REST_MS);
  }

  const finalState = await sidebar.getAttribute("data-state");
  await expect(areaPaths).toHaveCount(2);
  expect(pageErrors).toEqual([]);
  expect(finalState).not.toBeNull();

  const result = {
    condition,
    metrics,
    pageErrors,
    consoleErrors,
    failedRequests,
    seededAcquisitions: SEEDED_ACQUISITIONS,
    seededPricePoints: SEEDED_PRICE_POINTS,
    viewport: { width: 1440, height: 1600 },
    bothChartsVisible: bothVisible,
    chartBoxes,
  };
  console.log(`PROFILE_RESULT ${JSON.stringify(result)}`);
  const outPath = process.env.HOME_SIDEBAR_TOGGLE_PROFILE_OUT;
  if (outPath) {
    appendFileSync(outPath, `${JSON.stringify(result)}\n`);
  }
  return metrics;
};

const medianOf = (
  metrics: readonly ToggleMetric[],
  pick: (metric: ToggleMetric) => number,
): number => median(metrics.map(pick));

test.describe("home sidebar-toggle profile (#641 probe)", () => {
  test("baseline", async ({ page }) => {
    test.skip(
      !PROFILE_ENABLED,
      "set HOME_SIDEBAR_TOGGLE_PROFILE=1 to run the profile",
    );
    test.setTimeout(180_000);
    const metrics = await runProfile(page, "baseline");
    expect(
      medianOf(metrics, (metric) => metric.pathChanges),
    ).toBeGreaterThanOrEqual(0);
    expect(metrics).toHaveLength(TOGGLE_COUNT);
  });

  test("no-transition", async ({ page }) => {
    test.skip(
      !PROFILE_ENABLED,
      "set HOME_SIDEBAR_TOGGLE_PROFILE=1 to run the profile",
    );
    test.setTimeout(180_000);
    const metrics = await runProfile(page, "no-transition");
    expect(
      medianOf(metrics, (metric) => metric.pathChanges),
    ).toBeGreaterThanOrEqual(0);
    expect(metrics).toHaveLength(TOGGLE_COUNT);
  });

  test("reduced-motion", async ({ page }) => {
    test.skip(
      !PROFILE_ENABLED,
      "set HOME_SIDEBAR_TOGGLE_PROFILE=1 to run the profile",
    );
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const metrics = await runProfile(page, "reduced-motion");
    expect(
      medianOf(metrics, (metric) => metric.pathChanges),
    ).toBeGreaterThanOrEqual(0);
    expect(metrics).toHaveLength(TOGGLE_COUNT);
  });
});
