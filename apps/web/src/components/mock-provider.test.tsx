import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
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
    vi.restoreAllMocks();
  });

  it("renders children once the worker has started", async () => {
    startMockWorker.mockResolvedValue(undefined);

    renderProvider();

    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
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
});
