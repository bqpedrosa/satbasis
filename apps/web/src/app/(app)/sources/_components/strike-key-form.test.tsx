import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSources,
  ledgerRepository,
  listSources,
  readStrikeKey,
  sourceRepository,
} from "@/lib/db";
import messages from "../../../../../messages/en.json";
import { StrikeKeyForm } from "./strike-key-form";

const SECRET = "fake-strike-key-for-tests";

const renderForm = (onDone = vi.fn()) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <StrikeKeyForm onDone={onDone} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onDone, queryClient };
};

const dumpCaches = (queryClient: QueryClient): string =>
  JSON.stringify({
    queries: queryClient
      .getQueryCache()
      .getAll()
      .map((query) => ({ key: query.queryKey, data: query.state.data })),
    mutations: queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => ({
        key: mutation.options.mutationKey,
        variables: mutation.state.variables,
        data: mutation.state.data,
      })),
  });

const fillAndSubmit = (label: string, apiKey: string, optIn = false) => {
  fireEvent.change(screen.getByTestId("source-label-input"), {
    target: { value: label },
  });
  fireEvent.change(screen.getByTestId("strike-key-input"), {
    target: { value: apiKey },
  });

  if (optIn) {
    fireEvent.click(screen.getByTestId("strike-key-opt-in"));
  }

  const form = screen.getByTestId("strike-key-submit").closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

const storedKeyFor = async (label: string): Promise<string | null> => {
  const source = (await listSources()).find((row) => row.label === label);

  return source === undefined ? null : readStrikeKey(source.id);
};

beforeEach(async () => {
  await ledgerRepository.clear();
  await clearSources();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("StrikeKeyForm", () => {
  it("never renders the key and clears it once the source is added", async () => {
    const { onDone, queryClient } = renderForm();

    fillAndSubmit("Strike live", SECRET);

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    expect(screen.getByTestId("strike-key-input")).toHaveValue("");
    expect(screen.getByTestId("strike-key-input")).toHaveAttribute(
      "type",
      "password",
    );
    expect(document.body.textContent).not.toContain(SECRET);
    expect(dumpCaches(queryClient)).not.toContain(SECRET);
  });

  it("keeps the key out of every log sink", async () => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "info"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
      vi.spyOn(console, "debug"),
    ];
    const { onDone } = renderForm();

    fillAndSubmit("Strike live", SECRET);

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
    }
  });

  it("explains a rejected key without adding a source", async () => {
    const { onDone } = renderForm();

    fillAndSubmit("Strike live", "nope");

    await waitFor(
      () => {
        expect(screen.getByTestId("strike-key-error")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    expect(screen.getByTestId("strike-key-error")).toHaveTextContent(
      "Strike rejected that key.",
    );
    expect(onDone).not.toHaveBeenCalled();
  });

  it("surfaces a storage failure at the submit control", async () => {
    vi.spyOn(sourceRepository, "upsertSources").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { onDone } = renderForm();

    fillAndSubmit("Strike live", SECRET);

    expect(
      await screen.findByTestId("strike-key-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("asks for a label before validating anything", async () => {
    const { onDone } = renderForm();

    fillAndSubmit("", SECRET);

    expect(screen.getByText("Give this source a label.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("keeps the opt-in off by default and states the key is not kept", () => {
    renderForm();

    expect(screen.getByTestId("strike-key-opt-in")).not.toBeChecked();
    expect(
      screen.getByText(/not kept after this session/i),
    ).toBeInTheDocument();
  });

  it("states the key is stored on this device once the opt-in is chosen", () => {
    renderForm();

    fireEvent.click(screen.getByTestId("strike-key-opt-in"));

    expect(screen.getByTestId("strike-key-opt-in")).toBeChecked();
    expect(
      screen.getByText(/stored on this device and never leaves it/i),
    ).toBeInTheDocument();
  });

  it("stores nothing unless the opt-in is chosen", async () => {
    const { onDone } = renderForm();

    fillAndSubmit("Strike live", SECRET);

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    expect(await storedKeyFor("Strike live")).toBeNull();
  });

  it("stores the key on this device when the opt-in is chosen", async () => {
    const { onDone } = renderForm();

    fillAndSubmit("Strike live", SECRET, true);

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    expect(await storedKeyFor("Strike live")).toBe(SECRET);
  });

  it("keeps the stored key out of the DOM, the caches and every log sink", async () => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "info"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
      vi.spyOn(console, "debug"),
    ];
    const { onDone, queryClient } = renderForm();

    fillAndSubmit("Strike live", SECRET, true);

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    expect(await storedKeyFor("Strike live")).toBe(SECRET);
    expect(document.body.textContent).not.toContain(SECRET);
    expect(dumpCaches(queryClient)).not.toContain(SECRET);

    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
    }
  });
});
