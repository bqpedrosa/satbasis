import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDeferred } from "../test/create-deferred";
import { usePendingSubmission } from "./use-pending-submission";

describe("usePendingSubmission", () => {
  it("is idle before a submission starts", () => {
    const { result } = renderHook(() => usePendingSubmission());

    expect(result.current.isPending).toBe(false);
  });

  it("stays pending until the task resolves", async () => {
    const task = createDeferred();
    const { result } = renderHook(() => usePendingSubmission());

    act(() => {
      void result.current.run(() => task.promise);
    });

    expect(result.current.isPending).toBe(true);

    await act(async () => {
      task.resolve();
    });

    await vi.waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
  });

  it("ends the pending state when the task rejects and keeps the rejection handled", async () => {
    const task = createDeferred();
    const { result } = renderHook(() => usePendingSubmission());

    act(() => {
      void result.current.run(() => task.promise);
    });

    expect(result.current.isPending).toBe(true);

    await act(async () => {
      task.reject(new Error("quota exceeded"));
    });

    await vi.waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
  });

  it("ignores a second submission until the first settles", async () => {
    const first = createDeferred();
    const second = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const { result } = renderHook(() => usePendingSubmission());

    act(() => {
      void result.current.run(() => first.promise);
    });

    await act(async () => {
      await result.current.run(second);
    });

    expect(second).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);

    await act(async () => {
      first.resolve();
    });

    await vi.waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
  });

  it("accepts a new submission once the previous one settled", async () => {
    const task = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const { result } = renderHook(() => usePendingSubmission());

    await act(async () => {
      await result.current.run(task);
    });
    await act(async () => {
      await result.current.run(task);
    });

    expect(task).toHaveBeenCalledTimes(2);
    expect(result.current.isPending).toBe(false);
  });
});
