"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { StateAlert } from "@/components/state-alert";
import { forgetPersistenceRequest, registerLocalDataClearer } from "@/lib";
import {
  chainStateRepository,
  ledgerRepository,
  seedDemoFixtures,
  sourceRepository,
  strikeKeyRepository,
} from "@/lib/db";

type LocalStoreProviderProps = {
  children: ReactNode;
  demo: boolean;
};

type LocalStoreState = "starting" | "ready" | "failed";

export const LocalStoreProvider = ({
  children,
  demo,
}: Readonly<LocalStoreProviderProps>) => {
  const t = useTranslations("Errors");
  const [state, setState] = useState<LocalStoreState>(
    demo ? "starting" : "ready",
  );

  useEffect(() => {
    const unregisterLedger = registerLocalDataClearer(ledgerRepository.clear);
    const unregisterSources = registerLocalDataClearer(sourceRepository.clear);
    const unregisterStrikeKeys = registerLocalDataClearer(
      strikeKeyRepository.clear,
    );
    const unregisterChainState = registerLocalDataClearer(
      chainStateRepository.clear,
    );
    const unregisterPersistence = registerLocalDataClearer(
      forgetPersistenceRequest,
    );

    return () => {
      unregisterLedger();
      unregisterSources();
      unregisterStrikeKeys();
      unregisterChainState();
      unregisterPersistence();
    };
  }, []);

  useEffect(() => {
    if (!demo) {
      return;
    }

    let active = true;

    void seedDemoFixtures({ demo })
      .then(() => {
        if (active) {
          setState("ready");
        }
      })
      .catch((error: unknown) => {
        console.error("[local store] failed to seed the demo fixtures", error);

        if (active) {
          setState("failed");
        }
      });

    return () => {
      active = false;
    };
  }, [demo]);

  if (state === "starting") {
    return null;
  }

  if (state === "failed") {
    return (
      <StateAlert
        testId="demo-seed-error"
        message={t("demoSeedFailed")}
        className="p-6 text-sm text-destructive"
      />
    );
  }

  return <>{children}</>;
};
