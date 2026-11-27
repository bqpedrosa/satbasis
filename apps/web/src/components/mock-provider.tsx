"use client";

import { type ReactNode, useEffect, useState } from "react";
import { type GateState, StateGate } from "@/components/state-gate";

type MockProviderProps = {
  children: ReactNode;
  enabled: boolean;
};

const MOCK_WORKER_STALL_MS = 4_000;

const MOCK_ALERTS = {
  failed: {
    testId: "mock-start-error",
    message: "mockWorkerStart",
    tone: "text-destructive",
  },
  stalled: {
    testId: "mock-worker-stalled",
    message: "mockWorkerStalled",
    tone: "text-muted-foreground",
  },
} as const;

const startWorker = async (): Promise<boolean> => {
  try {
    const { startMockWorker } = await import("@/mocks/browser");

    await startMockWorker();

    return true;
  } catch (error) {
    console.error("[msw] failed to start worker", error);

    return false;
  }
};

export const MockProvider = ({
  children,
  enabled,
}: Readonly<MockProviderProps>) => {
  const [state, setState] = useState<GateState>(enabled ? "starting" : "ready");

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let active = true;
    const stallTimer = setTimeout(() => {
      if (active) {
        setState("stalled");
      }
    }, MOCK_WORKER_STALL_MS);

    void startWorker().then((started) => {
      clearTimeout(stallTimer);

      if (active) {
        setState(started ? "ready" : "failed");
      }
    });

    return () => {
      active = false;
      clearTimeout(stallTimer);
    };
  }, [enabled]);

  return (
    <StateGate state={state} alerts={MOCK_ALERTS}>
      {children}
    </StateGate>
  );
};
