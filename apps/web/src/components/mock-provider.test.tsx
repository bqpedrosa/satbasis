import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { createDeferred } from "../test/create-deferred";
import { MockProvider } from "./mock-provider";

const startMockWorker = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("@/mocks/browser", () => ({ startMockWorker }));

const renderProvider = (enabled = true) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MockProvider enabled={enabled}>
        <p>ready</p>
      </MockProvider>
    </NextIntlClientProvider>,
  );

describe("MockProvider", () => {
  beforeEach(() => {
    startMockWorker.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders children once the worker has started", async () => {
    startMockWorker.mockResolvedValue(undefined);

    renderProvider();

    expect(document.querySelector("[data-gate-state]")).toHaveAttribute(
      "data-gate-state",
      "starting",
    );
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expect(document.querySelector("[data-gate-state]")).toHaveAttribute(
      "data-gate-state",
      "ready",
    );
    expect(startMockWorker).toHaveBeenCalledTimes(1);
  });

  it("names the worker when it never starts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    startMockWorker.mockRejectedValue(new Error("registration failed"));

    renderProvider();

    const alert = await screen.findByTestId("mock-start-error");

    expect(alert).toHaveTextContent(messages.Errors.mockWorkerStart);
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });

  it("renders children immediately when mocking is disabled", () => {
    renderProvider(false);

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(startMockWorker).not.toHaveBeenCalled();
  });

  it("says the mock worker has not started yet when it has not started after the wait", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    startMockWorker.mockReturnValue(new Promise<never>(() => undefined));

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(3_999);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("ready")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    const alert = screen.getByTestId("mock-worker-stalled");

    expect(document.querySelector("[data-gate-state]")).toHaveAttribute(
      "data-gate-state",
      "stalled",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(alert).toHaveTextContent(messages.Errors.mockWorkerStalled);
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });

  it("shows the app and never the stalled state when the worker starts before the wait", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const workerStart = createDeferred();
    startMockWorker.mockReturnValue(workerStart.promise);

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    await act(async () => {
      workerStart.resolve();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the stalled state with the app when a late worker starts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const workerStart = createDeferred();
    startMockWorker.mockReturnValue(workerStart.promise);

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByTestId("mock-worker-stalled")).toBeInTheDocument();

    await act(async () => {
      workerStart.resolve();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears the pending wait when the provider unmounts before the worker starts", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    startMockWorker.mockReturnValue(new Promise<never>(() => undefined));

    const { unmount } = renderProvider();

    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("never reaches the stalled state when mocking is disabled", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    renderProvider(false);

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(startMockWorker).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
