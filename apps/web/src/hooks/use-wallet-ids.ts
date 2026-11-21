import { useMemo } from "react";
import { useSources } from "./use-sources";

export const useWalletIds = (): readonly string[] | undefined => {
  const sources = useSources();

  return useMemo(
    () =>
      sources.data === undefined
        ? undefined
        : sources.data
            .filter((source) => source.kind === "wallet")
            .map((source) => source.id)
            .sort(),
    [sources.data],
  );
};
