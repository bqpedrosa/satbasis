"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { StateAlert } from "@/components/state-alert";

export type GateState = "starting" | "ready" | "stalled" | "failed";

type GateAlert = {
  testId: string;
  message: string;
  tone: string;
};

type StateGateProps = {
  children: ReactNode;
  state: GateState;
  alerts?: Partial<Record<GateState, GateAlert>>;
};

export const StateGate = ({
  children,
  state,
  alerts,
}: Readonly<StateGateProps>) => {
  const t = useTranslations("Errors");
  const alert = state === "ready" ? undefined : alerts?.[state];

  return (
    <div data-gate-state={state} className="contents">
      {alert === undefined ? (
        state === "ready" ? (
          children
        ) : null
      ) : (
        <StateAlert
          testId={alert.testId}
          message={t(alert.message)}
          className={`p-6 text-sm ${alert.tone}`}
        />
      )}
    </div>
  );
};
