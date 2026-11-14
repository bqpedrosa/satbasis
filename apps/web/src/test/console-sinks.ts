import { vi } from "vitest";

export const spyOnConsoleSinks = () => [
  vi.spyOn(console, "log"),
  vi.spyOn(console, "info"),
  vi.spyOn(console, "warn"),
  vi.spyOn(console, "error"),
  vi.spyOn(console, "debug"),
];
