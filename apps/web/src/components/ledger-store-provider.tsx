"use client";

import { type ReactNode, useEffect, useState } from "react";
import { registerLocalDataClearer } from "@/lib";
import { ledgerRepository, seedLedgerFixtures } from "@/lib/db";

type LedgerStoreProviderProps = {
  children: ReactNode;
  demo: boolean;
};

export const LedgerStoreProvider = ({
  children,
  demo,
}: Readonly<LedgerStoreProviderProps>) => {
  const [ready, setReady] = useState(!demo);

  useEffect(() => registerLocalDataClearer(ledgerRepository.clear), []);

  useEffect(() => {
    if (!demo) {
      return;
    }

    let active = true;

    void seedLedgerFixtures({ demo }).then(() => {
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
