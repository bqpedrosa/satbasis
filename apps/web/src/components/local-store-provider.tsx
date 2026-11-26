"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { StateAlert } from "@/components/state-alert";
import { forgetPersistenceRequest, registerLocalDataClearer } from "@/lib";
import {
  chainStateRepository,
  clearDeposits,
  clearPriceSeries,
  ledgerRepository,
  seedDemoFixtures,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
} from "@/lib/db";

type LocalStoreProviderProps = {
  children: ReactNode;
  demo: boolean;
};

type LocalStoreState = "starting" | "ready" | "failed" | "stalled";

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
  const t = useTranslations("Errors");
  const [state, setState] = useState<LocalStoreState>(
    demo ? "starting" : "ready",
  );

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

  if (state === "starting") {
    return null;
  }

  if (state === "failed" || state === "stalled") {
    const alert = STATE_ALERTS[state];

    return (
      <StateAlert
        testId={alert.testId}
        message={t(alert.message)}
        className={`p-6 text-sm ${alert.tone}`}
      />
    );
  }

  return <>{children}</>;
};
