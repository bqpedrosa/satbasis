"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const FREEZE_RELEASE_QUIET_MS = 250;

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
  const seededParentWidthRef = useRef<number | null>(null);
  const parentWidthRef = useRef<number | null>(null);
  const frozenRef = useRef(false);
  const expectingReleaseRef = useRef(false);
  const signalRef = useRef(signal);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const observerRef = useRef<ResizeObserver | null>(null);
  const parentObserverRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    const previous = signalRef.current;
    if (
      !pointsEqual(previous.points, signal.points) ||
      !Object.is(previous.range, signal.range) ||
      !Object.is(previous.currency, signal.currency)
    ) {
      signalRef.current = signal;
      setResizing(false);
    }
  }, [signal]);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    parentObserverRef.current?.disconnect();
    parentObserverRef.current = null;
    clearTimeout(releaseTimerRef.current);
    seededSizeRef.current = null;
    seededParentWidthRef.current = null;
    parentWidthRef.current = null;
    frozenRef.current = false;
    expectingReleaseRef.current = false;

    if (node === null || typeof ResizeObserver === "undefined") {
      return;
    }

    const scheduleRelease = (): void => {
      clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = setTimeout(() => {
        releaseTimerRef.current = undefined;
        frozenRef.current = false;
        expectingReleaseRef.current =
          parentWidthRef.current !== seededParentWidthRef.current;
        node.style.width = "";
      }, FREEZE_RELEASE_QUIET_MS);
    };

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const seededSize = seededSizeRef.current;

        if (seededSize === null) {
          seededSizeRef.current = { width, height };
          seededParentWidthRef.current = parentWidthRef.current;
          continue;
        }

        if (expectingReleaseRef.current) {
          expectingReleaseRef.current = false;
          seededSizeRef.current = { width, height };
          seededParentWidthRef.current = parentWidthRef.current;
          continue;
        }

        if (seededSize.width === width && seededSize.height === height) {
          continue;
        }

        if (!frozenRef.current) {
          frozenRef.current = true;
          node.style.width = `${seededSize.width}px`;
        }
        setResizing(true);
        scheduleRelease();
      }
    });

    observerRef.current = observer;
    observer.observe(node);

    if (node.parentElement !== null) {
      const parentObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          parentWidthRef.current = entry.contentRect.width;
          if (frozenRef.current) {
            scheduleRelease();
          }
        }
      });

      parentObserverRef.current = parentObserver;
      parentObserver.observe(node.parentElement);
    }
  }, []);

  return {
    containerRef,
    isAnimationActive: !reducedMotion && !resizing,
  };
};
