"use client";

import { type ReactNode, useEffect, useState } from "react";
import { registerLocalDataClearer } from "@/lib";
import { ledgerRepository, seedDemoFixtures, sourceRepository } from "@/lib/db";

type LocalStoreProviderProps = {
  children: ReactNode;
  demo: boolean;
};

export const LocalStoreProvider = ({
  children,
  demo,
}: Readonly<LocalStoreProviderProps>) => {
  const [ready, setReady] = useState(!demo);

  useEffect(() => {
    const unregisterLedger = registerLocalDataClearer(ledgerRepository.clear);
    const unregisterSources = registerLocalDataClearer(sourceRepository.clear);

    return () => {
      unregisterLedger();
      unregisterSources();
    };
  }, []);

  useEffect(() => {
    if (!demo) {
      return;
    }

    let active = true;

    void seedDemoFixtures({ demo }).then(() => {
      if (active) {
        setReady(true);
      }
    });

    return () => {
      active = false;
    };
  }, [demo]);

  if (!ready) {
    return null;
  }

  return <>{children}</>;
};
