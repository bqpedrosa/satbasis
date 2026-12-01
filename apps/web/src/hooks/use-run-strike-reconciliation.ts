import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  buildReconciliationRecord,
  createStrikeClient,
  type ReconciliationRecord,
  type StrikeRead,
} from "@zk-sats/core";
import {
  noteStorageWrite,
  QUERY_KEYS,
  readSessionStrikeKey,
  STRIKE_API_ORIGIN,
  strikeTransport,
} from "@/lib";
import {
  listEvents,
  listGroups,
  readStrikeKey,
  saveReconciliation,
} from "@/lib/db";

export type ReconciliationRun =
  | { ok: true; record: ReconciliationRecord; stored: boolean }
  | {
      ok: false;
      reason: "noKey" | "refused" | "rateLimited" | "unreachable" | "unusable";
    };

const readOrRefuse = async <T>(
  read: () => Promise<StrikeRead<T>>,
): Promise<StrikeRead<T> | null> => {
  try {
    return await read();
  } catch {
    return null;
  }
};

const refusalOf = (status: number): ReconciliationRun | null => {
  if (status === 401) {
    return { ok: false, reason: "refused" };
  }

  if (status === 429) {
    return { ok: false, reason: "rateLimited" };
  }

  return null;
};

export const useRunStrikeReconciliation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      sourceId,
    }: {
      sourceId: string;
    }): Promise<ReconciliationRun> => {
      const storedKey = await readStrikeKey(sourceId).catch(() => null);
      const key = storedKey ?? readSessionStrikeKey(sourceId);

      if (key === null) {
        return { ok: false, reason: "noKey" };
      }

      const client = createStrikeClient({ transport: strikeTransport });
      const balances = await readOrRefuse(() =>
        client.readBalances(STRIKE_API_ORIGIN, key),
      );

      if (balances === null) {
        return { ok: false, reason: "unreachable" };
      }

      const balanceRefusal = refusalOf(balances.status);

      if (balanceRefusal !== null) {
        return balanceRefusal;
      }

      if (balances.status !== 200 || balances.data === null) {
        return { ok: false, reason: "unusable" };
      }

      const deposits = await readOrRefuse(() =>
        client.readDeposits(STRIKE_API_ORIGIN, key),
      );

      if (deposits === null) {
        return { ok: false, reason: "unreachable" };
      }

      const depositRefusal = refusalOf(deposits.status);

      if (depositRefusal !== null) {
        return depositRefusal;
      }

      if (deposits.status !== 200 || deposits.data === null) {
        return { ok: false, reason: "unusable" };
      }

      const [events, groups] = await Promise.all([listEvents(), listGroups()]);
      const build = buildReconciliationRecord({
        sourceId,
        checkedAt: Date.now(),
        balances: balances.data,
        deposits: deposits.data,
        events,
        groups,
      });

      if (!build.ok) {
        return { ok: false, reason: "unusable" };
      }

      try {
        await saveReconciliation(build.record);
      } catch {
        return { ok: true, record: build.record, stored: false };
      }

      void noteStorageWrite();
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.reconciliations.forSource(sourceId),
      });

      return { ok: true, record: build.record, stored: true };
    },
  });
};
