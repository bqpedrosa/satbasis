import { useQuery } from "@tanstack/react-query";
import { type FxSeries, fxSeriesSchema } from "@zk-sats/core";
import { QUERY_KEYS } from "@/lib";

const fxSeriesQueryOptions = () => ({
  queryKey: QUERY_KEYS.fx.series,
  retry: false as const,
  queryFn: async (): Promise<FxSeries | null> => {
    try {
      const response = await fetch("/api/v1/fx/series");

      if (!response.ok) {
        return null;
      }

      const body: unknown = await response.json();
      const candidate =
        body !== null &&
        typeof body === "object" &&
        "data" in body &&
        (body as { data: unknown }).data !== undefined
          ? (body as { data: unknown }).data
          : body;
      const parsed = fxSeriesSchema.safeParse(candidate);

      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  },
});

export const useFxSeries = () => useQuery(fxSeriesQueryOptions());
