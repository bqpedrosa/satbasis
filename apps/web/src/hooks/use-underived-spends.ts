import { deriveUnderivedSpends, type UnderivedSpend } from "@satbasis/core";
import { useMemo } from "react";
import { useChainState } from "./use-chain-state";
import { useWalletIds } from "./use-wallet-ids";

const noUnderivedSpends: ReadonlyMap<string, UnderivedSpend> = new Map();

export const useUnderivedSpends = (): ReadonlyMap<string, UnderivedSpend> => {
  const chainState = useChainState(useWalletIds());

  return useMemo(
    () =>
      chainState.data === undefined
        ? noUnderivedSpends
        : new Map(
            deriveUnderivedSpends(chainState.data).map(
              (entry) => [entry.txid, entry] as const,
            ),
          ),
    [chainState.data],
  );
};
