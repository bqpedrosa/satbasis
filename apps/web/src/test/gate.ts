import { expect } from "vitest";

export const gateOf = (container: ParentNode = document): Element | null =>
  container.querySelector("[data-gate-state]");

export const expectGateState = (state: string): void => {
  expect(gateOf()).toHaveAttribute("data-gate-state", state);
};
