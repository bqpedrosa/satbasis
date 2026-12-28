import "client-only";
import { makeDemoLedgerEvents, makeDemoSources } from "@satbasis/core/fixtures";
import { DEMO_SEEDED_KEY } from "./database-names";
import { ledgerRepository } from "./ledger-repository";
import { sourceRepository } from "./source-repository";

const hasSeededDemo = (): boolean =>
  typeof window !== "undefined" &&
  window.localStorage.getItem(DEMO_SEEDED_KEY) !== null;

const markDemoSeeded = (): void => {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(DEMO_SEEDED_KEY, "1");
  }
};

export const seedDemoFixtures = async ({
  demo,
}: {
  demo: boolean;
}): Promise<void> => {
  if (
    !demo ||
    hasSeededDemo() ||
    ((await ledgerRepository.listEvents()).length > 0 &&
      (await sourceRepository.listSources()).length > 0)
  ) {
    return;
  }

  await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
  await sourceRepository.upsertSources(makeDemoSources());
  markDemoSeeded();
};
