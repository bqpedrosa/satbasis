"use client";

import { useCallback, useRef, useState } from "react";

const CHART_ANIMATION_SETTLE_MS = 250;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type SeededSize = {
  width: number;
  height: number;
};

const useReducedMotion = (): boolean => {
  const [reducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches,
  );

  return reducedMotion;
};

export const useChartAnimation = (): {
  containerRef: (node: HTMLDivElement | null) => void;
  isAnimationActive: boolean;
} => {
  const [resizing, setResizing] = useState(false);
  const reducedMotion = useReducedMotion();
  const seededSizeRef = useRef<SeededSize | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const observerRef = useRef<ResizeObserver | null>(null);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    clearTimeout(settleTimerRef.current);
    seededSizeRef.current = null;

    if (node === null || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const seededSize = seededSizeRef.current;

        if (seededSize === null) {
          seededSizeRef.current = { width, height };
          continue;
        }

        if (seededSize.width === width && seededSize.height === height) {
          continue;
        }

        seededSizeRef.current = { width, height };
        setResizing(true);
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = setTimeout(() => {
          setResizing(false);
        }, CHART_ANIMATION_SETTLE_MS);
      }
    });

    observerRef.current = observer;
    observer.observe(node);
  }, []);

  return {
    containerRef,
    isAnimationActive: !reducedMotion && !resizing,
  };
};
