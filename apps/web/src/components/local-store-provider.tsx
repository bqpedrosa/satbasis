"use client";

import { type ReactNode, useEffect, useState } from "react";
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

export const LocalStoreProvider = ({
  children,
  demo,
}: Readonly<LocalStoreProviderProps>) => {
  const [ready, setReady] = useState(!demo);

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
