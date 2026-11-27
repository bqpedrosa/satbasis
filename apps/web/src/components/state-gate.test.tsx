import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { type GateState, StateGate } from "./state-gate";

const ALERTS = {
  failed: {
    testId: "gate-failed",
    message: "demoSeedFailed",
    tone: "text-destructive",
  },
  stalled: {
    testId: "gate-stalled",
    message: "demoSeedStalled",
    tone: "text-muted-foreground",
  },
} as const;

const renderGate = (state: GateState) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <StateGate state={state} alerts={ALERTS}>
        <p>ready</p>
      </StateGate>
    </NextIntlClientProvider>,
  );

const gateOf = (container: HTMLElement) =>
  container.querySelector("[data-gate-state]");

describe("StateGate", () => {
  it("publishes starting with no children", () => {
    const { container } = renderGate("starting");

    expect(gateOf(container)).toHaveAttribute("data-gate-state", "starting");
    expect(gateOf(container)).toBeEmptyDOMElement();
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });

  it("publishes ready around its children", () => {
    const { container } = renderGate("ready");

    expect(gateOf(container)).toHaveAttribute("data-gate-state", "ready");
    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("publishes stalled with its alert instead of the children", () => {
    const { container } = renderGate("stalled");

    expect(gateOf(container)).toHaveAttribute("data-gate-state", "stalled");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByTestId("gate-stalled")).toHaveTextContent(
      messages.Errors.demoSeedStalled,
    );
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });

  it("publishes failed with its alert instead of the children", () => {
    const { container } = renderGate("failed");

    expect(gateOf(container)).toHaveAttribute("data-gate-state", "failed");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByTestId("gate-failed")).toHaveTextContent(
      messages.Errors.demoSeedFailed,
    );
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });
});
