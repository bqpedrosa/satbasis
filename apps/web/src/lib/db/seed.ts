import "client-only";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { ledgerRepository } from "./ledger-repository";

const DEMO_SEEDED_KEY = "zk-sats.demo-seeded";

const hasSeededDemo = (): boolean =>
  typeof window !== "undefined" &&
  window.localStorage.getItem(DEMO_SEEDED_KEY) !== null;

const markDemoSeeded = (): void => {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(DEMO_SEEDED_KEY, "1");
  }
};

export const seedLedgerFixtures = async ({
  demo,
}: {
  demo: boolean;
}): Promise<void> => {
  if (
    !demo ||
    hasSeededDemo() ||
    (await ledgerRepository.listEvents()).length > 0
  ) {
    return;
  }

  await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
  markDemoSeeded();
};
