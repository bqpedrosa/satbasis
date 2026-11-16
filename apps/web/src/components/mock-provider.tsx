"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { StateAlert } from "@/components/state-alert";

type MockProviderProps = {
  children: ReactNode;
  enabled: boolean;
};

type WorkerState = "starting" | "ready" | "failed";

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
  const t = useTranslations("Errors");
  const [state, setState] = useState<WorkerState>(
    enabled ? "starting" : "ready",
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let active = true;

    void startWorker().then((started) => {
      if (active) {
        setState(started ? "ready" : "failed");
      }
    });

    return () => {
      active = false;
    };
  }, [enabled]);

  if (state === "failed") {
    return (
      <StateAlert
        testId="mock-start-error"
        message={t("mockWorkerStart")}
        className="p-6 text-sm text-destructive"
      />
    );
  }

  if (state === "starting") {
    return null;
  }

  return <>{children}</>;
};
