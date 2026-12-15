"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CHART_ANIMATION_SETTLE_MS = 250;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type SeededSize = {
  width: number;
  height: number;
};

type ChartAnimationSignal = {
  points: unknown;
  range: unknown;
  currency: unknown;
};

const pointEqual = (previous: unknown, next: unknown): boolean =>
  Object.is(previous, next) ||
  (typeof previous === "object" &&
    previous !== null &&
    typeof next === "object" &&
    next !== null &&
    Object.keys(previous).length === Object.keys(next).length &&
    Object.keys(previous).every((key) =>
      Object.is(
        (previous as Record<string, unknown>)[key],
        (next as Record<string, unknown>)[key],
      ),
    ));

const pointsEqual = (previous: unknown, next: unknown): boolean =>
  Object.is(previous, next) ||
  (Array.isArray(previous) &&
    Array.isArray(next) &&
    previous.length === next.length &&
    previous.every((point, index) => pointEqual(point, next[index])));

const useReducedMotion = (): boolean => {
  const [reducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches,
  );

  return reducedMotion;
};

export const useChartAnimation = (
  signal: Readonly<ChartAnimationSignal>,
): {
  containerRef: (node: HTMLDivElement | null) => void;
  isAnimationActive: boolean;
} => {
  const [resizing, setResizing] = useState(false);
  const reducedMotion = useReducedMotion();
  const seededSizeRef = useRef<SeededSize | null>(null);
  const signalRef = useRef(signal);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const observerRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    const previous = signalRef.current;
    if (
      !pointsEqual(previous.points, signal.points) ||
      !Object.is(previous.range, signal.range) ||
      !Object.is(previous.currency, signal.currency)
    ) {
      signalRef.current = signal;
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = undefined;
      setResizing(false);
    }
  }, [signal]);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = undefined;
    seededSizeRef.current = null;

    if (node === null || typeof ResizeObserver === "undefined") {
      return;
    }

    const scheduleSettle = (): void => {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = undefined;
        setResizing(false);
      }, CHART_ANIMATION_SETTLE_MS);
    };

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
        scheduleSettle();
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
