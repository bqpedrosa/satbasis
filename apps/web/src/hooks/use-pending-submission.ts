"use client";

import { useCallback, useRef, useState } from "react";

type PendingSubmission = {
  isPending: boolean;
  run: (task: () => Promise<void>) => Promise<void>;
};

export const usePendingSubmission = (): PendingSubmission => {
  const running = useRef(false);
  const [isPending, setIsPending] = useState(false);

  const run = useCallback(async (task: () => Promise<void>) => {
    if (running.current) {
      return;
    }

    running.current = true;
    setIsPending(true);

    try {
      await task();
    } catch {
      return;
    } finally {
      running.current = false;
      setIsPending(false);
    }
  }, []);

  return { isPending, run };
};
