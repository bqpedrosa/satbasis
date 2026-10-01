"use client";

import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";
import "./register-local-data";

export const worker = setupWorker(...handlers);

let startPromise: Promise<unknown> | null = null;

export const startMockWorker = (): Promise<unknown> => {
  if (!startPromise) {
    startPromise = worker
      .start({ onUnhandledRequest: "bypass" })
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          error.message.includes("already enabled")
        ) {
          return undefined;
        }
        throw error;
      });
  }

  return startPromise;
};
