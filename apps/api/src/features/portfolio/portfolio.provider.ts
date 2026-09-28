import type {
  PortfolioBucketKind,
  PortfolioSnapshot,
  PortfolioSourceBreakdown,
  PortfolioValuePoint,
  PortfolioWarning,
  PriceSeries,
} from "@zk-sats/core";

const SATS_PER_BTC = 100_000_000;
const MINOR_UNITS_PER_MAJOR = 100;
const DAY_MS = 86_400_000;
const DEMO_BACKUP_AGE_DAYS = 12;

type DemoAcquisition = {
  daysAgo: number;
  sats: number;
  costMinor: number;
  sourceId: string | null;
  label: string | null;
  kind: PortfolioBucketKind;
};

const DEMO_ACQUISITIONS: readonly DemoAcquisition[] = [
  {
    daysAgo: 400,
    sats: 1_500_000,
    costMinor: 70_000,
    sourceId: "src_strike",
    label: "Strike",
    kind: "strike-api",
  },
  {
    daysAgo: 250,
    sats: 800_000,
    costMinor: 42_000,
    sourceId: "src_cold",
    label: "Cold storage",
    kind: "wallet",
  },
  {
    daysAgo: 120,
    sats: 600_000,
    costMinor: 33_000,
    sourceId: "src_cold",
    label: "Cold storage",
    kind: "wallet",
  },
  {
    daysAgo: 30,
    sats: 500_000,
    costMinor: 27_000,
    sourceId: "src_strike",
    label: "Strike",
    kind: "strike-api",
  },
  {
    daysAgo: 7,
    sats: 320_000,
    costMinor: 0,
    sourceId: null,
    label: null,
    kind: "unknown",
  },
];

const toValueMinor = (sats: number, price: number): number =>
  Math.round((sats / SATS_PER_BTC) * price * MINOR_UNITS_PER_MAJOR);

const toBreakdown = (
  acquisitions: readonly DemoAcquisition[],
  lastPrice: number,
): PortfolioSourceBreakdown[] => {
  const buckets = new Map<string, PortfolioSourceBreakdown>();

  for (const acquisition of acquisitions) {
    const key = `${acquisition.kind}:${acquisition.sourceId ?? "unknown"}`;
    const bucket = buckets.get(key) ?? {
      sourceId: acquisition.sourceId,
      label: acquisition.label,
      kind: acquisition.kind,
      sats: 0,
      valueMinor: 0,
    };

    bucket.sats += acquisition.sats;
    buckets.set(key, bucket);
  }

  return [...buckets.values()].map((bucket) => ({
    ...bucket,
    valueMinor: toValueMinor(bucket.sats, lastPrice),
  }));
};

const toWarnings = (): PortfolioWarning[] => [
  {
    id: "unknown-basis",
    kind: "unknownBasis",
    sourceId: null,
    label: null,
    count: DEMO_ACQUISITIONS.filter(
      (acquisition) => acquisition.kind === "unknown",
    ).length,
  },
  {
    id: "backup-age",
    kind: "backupAge",
    sourceId: null,
    label: null,
    count: DEMO_BACKUP_AGE_DAYS,
  },
  {
    id: "sync-error",
    kind: "syncError",
    sourceId: "src_strike",
    label: "Strike",
    count: null,
  },
];

export const toPortfolioSnapshot = (series: PriceSeries): PortfolioSnapshot => {
  const lastPoint = series.points.at(-1);
  const now = lastPoint?.timestamp ?? Date.now();
  const lastPrice = lastPoint?.price ?? 0;

  const acquisitions = DEMO_ACQUISITIONS.map((acquisition) => ({
    ...acquisition,
    occurredAt: now - acquisition.daysAgo * DAY_MS,
  })).sort((left, right) => left.occurredAt - right.occurredAt);

  const points: PortfolioValuePoint[] = series.points.map((point) => {
    const sats = acquisitions
      .filter((acquisition) => acquisition.occurredAt <= point.timestamp)
      .reduce((total, acquisition) => total + acquisition.sats, 0);

    return {
      timestamp: point.timestamp,
      valueMinor: toValueMinor(sats, point.price),
    };
  });

  const sats = acquisitions.reduce(
    (total, acquisition) => total + acquisition.sats,
    0,
  );
  const costBasisMinor = acquisitions.reduce(
    (total, acquisition) => total + acquisition.costMinor,
    0,
  );

  return {
    currency: series.currency,
    sats,
    costBasisMinor,
    points,
    breakdown: toBreakdown(acquisitions, lastPrice),
    warnings: toWarnings(),
  };
};
