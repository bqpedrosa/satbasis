import { makeDemoSources } from "@satbasis/core/fixtures";
import { clearSources, clearStrikeKeys, upsertSources } from "@/lib/db";

export const resetSourceStore = async (): Promise<void> => {
  await clearStrikeKeys();
  await clearSources();
  await upsertSources(makeDemoSources());
};
