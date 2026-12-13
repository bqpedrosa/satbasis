"use client";

import { type ReactNode, useEffect, useState } from "react";
import { type GateState, StateGate } from "@/components/state-gate";
import { forgetPersistenceRequest, registerLocalDataClearer } from "@/lib";
import {
  chainStateRepository,
  clearDeposits,
  clearFxSeries,
  clearPriceSeries,
  ledgerRepository,
  reconciliationRepository,
  seedDemoFixtures,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
} from "@/lib/db";

type LocalStoreProviderProps = {
  children: ReactNode;
  demo: boolean;
};

const DEMO_SEED_STALL_MS = 4_000;

const STATE_ALERTS = {
  failed: {
    testId: "demo-seed-error",
    message: "demoSeedFailed",
    tone: "text-destructive",
  },
  stalled: {
    testId: "demo-seed-stalled",
    message: "demoSeedStalled",
    tone: "text-muted-foreground",
  },
} as const;

export const LocalStoreProvider = ({
  children,
  demo,
}: Readonly<LocalStoreProviderProps>) => {
  const [state, setState] = useState<GateState>(demo ? "starting" : "ready");

  useEffect(() => {
    const unregisterLedger = registerLocalDataClearer(
      "ledger",
      ledgerRepository.clear,
    );
    const unregisterDeposits = registerLocalDataClearer(
      "deposits",
      clearDeposits,
    );
    const unregisterSources = registerLocalDataClearer(
      "sources",
      sourceRepository.clear,
    );
    const unregisterStrikeKeys = registerLocalDataClearer(
      "strikeKeys",
      strikeKeyRepository.clear,
    );
    const unregisterStatements = registerLocalDataClearer(
      "statements",
      statementRepository.clear,
    );
    const unregisterChainState = registerLocalDataClearer(
      "chainState",
      chainStateRepository.clear,
    );
    const unregisterPrices = registerLocalDataClearer(
      "prices",
      clearPriceSeries,
    );
    const unregisterFxSeries = registerLocalDataClearer(
      "fxSeries",
      clearFxSeries,
    );
    const unregisterReconciliations = registerLocalDataClearer(
      "reconciliations",
      reconciliationRepository.clear,
    );
    const unregisterPersistence = registerLocalDataClearer(
      "persistence",
      forgetPersistenceRequest,
    );

    return () => {
      unregisterLedger();
      unregisterDeposits();
      unregisterSources();
      unregisterStrikeKeys();
      unregisterStatements();
      unregisterChainState();
      unregisterPrices();
      unregisterFxSeries();
      unregisterReconciliations();
      unregisterPersistence();
    };
  }, []);

  useEffect(() => {
    if (!demo) {
      return;
    }

    let active = true;
    const stallTimer = setTimeout(() => {
      if (active) {
        setState("stalled");
      }
    }, DEMO_SEED_STALL_MS);

    void seedDemoFixtures({ demo })
      .then(() => {
        clearTimeout(stallTimer);

        if (active) {
          setState("ready");
        }
      })
      .catch((error: unknown) => {
        console.error("[local store] failed to seed the demo fixtures", error);
        clearTimeout(stallTimer);

        if (active) {
          setState("failed");
        }
      });

    return () => {
      active = false;
      clearTimeout(stallTimer);
    };
  }, [demo]);

  return (
    <StateGate state={state} alerts={STATE_ALERTS}>
      {children}
    </StateGate>
  );
};
