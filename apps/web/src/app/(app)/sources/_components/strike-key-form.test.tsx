import type { Source } from "@satbasis/core";
import { makeDemoSource } from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAllSessionStrikeKeys, readSessionStrikeKey } from "@/lib";
import {
  clearSources,
  clearStrikeKeys,
  ledgerRepository,
  listSources,
  readStrikeKey,
  sourceRepository,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../../../../messages/en.json";
import { spyOnConsoleSinks } from "../../../../test/console-sinks";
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

const submitForm = (): void => {
  const form = screen.getByTestId("strike-key-submit").closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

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

  submitForm();
};

const renderBoundForm = (account: Source, onDone = vi.fn()) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <StrikeKeyForm onDone={onDone} boundAccount={account} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onDone, queryClient };
};

const storedKeyFor = async (label: string): Promise<string | null> => {
  const source = (await listSources()).find((row) => row.label === label);

  return source === undefined ? null : readStrikeKey(source.id);
};

beforeEach(async () => {
  forgetAllSessionStrikeKeys();
  await ledgerRepository.clear();
  await clearSources();
  await clearStrikeKeys();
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
    const spies = spyOnConsoleSinks();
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

    await screen.findByTestId("source-label-input");
    fillAndSubmit("Strike live", SECRET);

    expect(
      await screen.findByTestId("strike-key-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("keeps the shared message when a new account's key cannot be stored", async () => {
    vi.spyOn(db["strike-keys"], "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { onDone } = renderForm();

    await screen.findByTestId("source-label-input");
    fillAndSubmit("Strike live", SECRET, true);

    expect(
      await screen.findByTestId("strike-key-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(await listSources()).toEqual([]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows the key-was-not-stored refusal naming the existing account", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_strike",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    vi.spyOn(db["strike-keys"], "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { onDone } = renderForm();

    await screen.findByTestId("strike-account-select");
    fireEvent.change(screen.getByTestId("strike-key-input"), {
      target: { value: SECRET },
    });
    fireEvent.click(screen.getByTestId("strike-key-opt-in"));
    submitForm();

    expect(
      await screen.findByTestId("strike-key-not-stored"),
    ).toHaveTextContent(
      "The key was not stored. Strike main is saved on this device without a key.",
    );
    expect(
      screen.queryByTestId("strike-key-write-error"),
    ).not.toBeInTheDocument();
    expect(await listSources()).toHaveLength(1);
    expect(await storedKeyFor("Strike main")).toBeNull();
    expect(document.body.textContent).not.toContain(SECRET);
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

    const notice = screen.getByText(/not kept after this session/i);

    expect(screen.getByTestId("strike-key-opt-in")).not.toBeChecked();
    expect(notice).toBeInTheDocument();
    expect(notice).not.toHaveTextContent(/backup/i);
    expect(notice).not.toHaveTextContent(/export/i);
    expect(notice).not.toHaveTextContent(/\.zksats/i);
  });

  it("states the key is kept on this device and rides only in an exported backup once the opt-in is chosen", () => {
    renderForm();

    fireEvent.click(screen.getByTestId("strike-key-opt-in"));

    const notice = screen.getByText(/kept on this device/i);

    expect(screen.getByTestId("strike-key-opt-in")).toBeChecked();
    expect(notice).toHaveTextContent(/^Read-only\./);
    expect(notice).toHaveTextContent(
      /an exported \.satbasis backup carries it only inside the passphrase-encrypted file/,
    );
    expect(notice).toHaveTextContent(/never sent to our server/);
    expect(notice).toHaveTextContent(/never logged/i);
    expect(notice).toHaveTextContent(/never cached/i);
    expect(notice).not.toHaveTextContent(/never leaves/i);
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
    const spies = spyOnConsoleSinks();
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

  it("adds a key bound to the given account with no picker and no label field", async () => {
    const account = makeDemoSource({
      id: "src_strike",
      kind: "strike",
      label: "Strike bound",
    });
    await upsertSources([account]);
    const { onDone } = renderBoundForm(account);

    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();
    expect(screen.getByTestId("strike-key-opt-in")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("strike-key-input"), {
      target: { value: SECRET },
    });
    fireEvent.click(screen.getByTestId("strike-key-opt-in"));
    submitForm();

    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );

    expect(await storedKeyFor("Strike bound")).toBe(SECRET);
    expect(readSessionStrikeKey(account.id)).toBe(SECRET);
    expect(await listSources()).toHaveLength(1);
  });

  it("writes nothing for a rejected key bound to the given account", async () => {
    const account = makeDemoSource({
      id: "src_strike",
      kind: "strike",
      label: "Strike bound",
    });
    await upsertSources([account]);
    const { onDone } = renderBoundForm(account);

    fireEvent.change(screen.getByTestId("strike-key-input"), {
      target: { value: "nope" },
    });
    fireEvent.click(screen.getByTestId("strike-key-opt-in"));
    submitForm();

    expect(await screen.findByTestId("strike-key-error")).toBeInTheDocument();
    expect(await storedKeyFor("Strike bound")).toBeNull();
    expect(readSessionStrikeKey(account.id)).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });
});
