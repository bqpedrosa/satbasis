import { appendFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import type { AcquisitionEvent } from "@zk-sats/core";
import { seedLedgerRows, seedPreferences } from "./ledger-helpers";

const PROFILE_ENABLED = process.env.HOME_SIDEBAR_TOGGLE_PROFILE === "1";
const TOGGLE_COUNT = 9;
const WINDOW_MS = 2_000;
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
  mutationTimes: number[];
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
    mutationTimes: [],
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

  const mutationObserver = new MutationObserver((records) => {
    for (const _record of records) {
      data.mutationTimes.push(performance.now());
    }
  });
  for (const chart of charts) {
    mutationObserver.observe(chart, {
      attributes: true,
      childList: true,
      subtree: true,
    });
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
    mutationObserver.disconnect();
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
    mutationTimes: profile.mutationTimes,
    longTasks: profile.longTasks,
  };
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
    mutationCount: profile.mutationTimes.filter((t) =>
      inWindow(t, t0, windowEnd),
    ).length,
    maxSizeMismatchPx,
    settledAfterMs: settledFrame ? settledFrame.t - t0 : -1,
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

  await seedPreferences(page, { currency: "USD", lastBackupAt: null });
  await seedLedgerRows(page, {
    events: [
      acquisition("evt_first", Date.UTC(2024, 0, 10), 1_000_000, 20_000),
      acquisition("evt_second", Date.UTC(2024, 1, 20), 500_000, 15_000),
    ],
  });

  const areaPaths = page.locator('[data-slot="chart"] .recharts-area-curve');
  await expect(areaPaths).toHaveCount(2);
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
