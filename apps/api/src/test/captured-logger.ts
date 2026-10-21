import pino from "pino";

export type CapturedLogEntry = Record<string, unknown>;

export type CapturedLogger = {
  logger: pino.Logger;
  entries: () => CapturedLogEntry[];
  text: () => string;
};

export const createCapturedLogger = (): CapturedLogger => {
  const lines: string[] = [];
  const logger = pino(
    { level: "info" },
    {
      write: (line: string) => {
        lines.push(line);
      },
    },
  );

  const entries = (): CapturedLogEntry[] =>
    lines
      .join("")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as CapturedLogEntry);

  return { logger, entries, text: () => lines.join("") };
};

export const completedEntries = (
  captured: CapturedLogger,
): CapturedLogEntry[] =>
  captured.entries().filter((entry) => entry.msg === "request completed");

export const completedClientIds = (captured: CapturedLogger): unknown[] =>
  completedEntries(captured).map((entry) => entry.clientId);
