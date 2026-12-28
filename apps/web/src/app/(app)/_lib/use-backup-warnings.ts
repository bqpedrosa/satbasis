import type { PortfolioWarning } from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { usePreferences } from "@/hooks/use-preferences";
import { QUERY_KEYS } from "@/lib";
import { countEvents } from "@/lib/db";
import {
  BACKUP_AGE_WARNING_DAYS,
  getBackupAgeDays,
} from "../settings/_lib/settings";

const backupAgeWarning = (count: number | null): PortfolioWarning => ({
  id: "backup-age",
  kind: "backupAge",
  sourceId: null,
  label: null,
  count,
  sats: null,
  checkedAt: null,
});

export const useBackupWarnings = (): PortfolioWarning[] => {
  const { lastBackupAt } = usePreferences();
  const { data: eventCount } = useQuery({
    queryKey: QUERY_KEYS.ledger.eventCount,
    queryFn: countEvents,
  });

  if (eventCount === undefined || eventCount === 0) {
    return [];
  }

  if (lastBackupAt === null) {
    return [backupAgeWarning(null)];
  }

  const ageDays = getBackupAgeDays(lastBackupAt, Date.now());

  return ageDays >= BACKUP_AGE_WARNING_DAYS ? [backupAgeWarning(ageDays)] : [];
};
