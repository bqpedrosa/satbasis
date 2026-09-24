"use client";

import { type ReactNode, useEffect, useState } from "react";

type MockProviderProps = {
  children: ReactNode;
  enabled: boolean;
};

export const MockProvider = ({
  children,
  enabled,
}: Readonly<MockProviderProps>) => {
  const [ready, setReady] = useState(!enabled);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let active = true;

    void import("@/mocks/browser")
      .then(({ startMockWorker }) => startMockWorker())
      .then(() => {
        if (active) {
          setReady(true);
        }
      })
      .catch((error) => {
        console.error("[msw] failed to start worker", error);
      });

    return () => {
      active = false;
    };
  }, [enabled]);

  if (!ready) {
    return null;
  }

  return <>{children}</>;
};
