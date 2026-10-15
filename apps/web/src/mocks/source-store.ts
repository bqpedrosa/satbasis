import { makeDemoSources } from "@zk-sats/core/fixtures";
import { clearSources, upsertSources } from "@/lib/db";

export const resetSourceStore = async (): Promise<void> => {
  await clearSources();
  await upsertSources(makeDemoSources());
};
