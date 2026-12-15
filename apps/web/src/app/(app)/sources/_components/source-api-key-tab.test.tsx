import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Source } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetAllSessionStrikeKeys,
  readSessionStrikeKey,
  rememberStrikeKey,
} from "@/lib";
import { clearStrikeKeys, readStrikeKey, saveStrikeKey } from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../../../../messages/en.json";
import { makeSource } from "../../../../test/backup-fixtures";
import { SourceApiKeyTab } from "./source-api-key-tab";

const SECRET = "fake-strike-key-for-tests";
const OTHER_SECRET = "fake-other-strike-key-for-tests";

const makeStrikeSource = (overrides: Partial<Source> = {}): Source =>
  makeSource({
    id: "src_strike",
    kind: "strike",
    label: "Strike",
    ...overrides,
  });

const renderTab = (source: Source = makeStrikeSource()) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <SourceApiKeyTab source={source} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

const submitBoundForm = (): void => {
  const form = screen.getByTestId("strike-key-submit").closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

const fillBoundKey = (apiKey: string, optIn = false): void => {
  fireEvent.change(screen.getByTestId("strike-key-input"), {
    target: { value: apiKey },
  });

  if (optIn) {
    fireEvent.click(screen.getByTestId("strike-key-opt-in"));
  }

  submitBoundForm();
};

const expectStateLineRow = (
  state: HTMLElement,
  addControl: HTMLElement,
): void => {
  expect(state.parentElement).toBe(addControl.parentElement);
  expect(state.parentElement).toHaveClass(
    "flex",
    "w-full",
    "items-center",
    "justify-between",
  );
  expect(
    state.compareDocumentPosition(addControl) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(state.parentElement?.lastElementChild).toBe(addControl);
};

beforeEach(async () => {
  forgetAllSessionStrikeKeys();
  await clearStrikeKeys();
});

afterEach(() => {
  forgetAllSessionStrikeKeys();
  vi.restoreAllMocks();
});

describe("SourceApiKeyTab", () => {
  it("names the persisted state and disables Add while a persisted key is present", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    expect(
      await screen.findByText("A key is kept on this device for this account."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-api-key-add")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Delete API Key" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove key" }),
    ).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("names the session-only state and disables Add while a session key is present", async () => {
    const source = makeStrikeSource();
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    expect(
      await screen.findByText(
        "A key is kept for this session only for this account.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-api-key-add")).toBeDisabled();
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("names the no-key state with Add enabled and reveals the bound form from Add", async () => {
    renderTab();

    expect(
      await screen.findByText("No key is kept for this account."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-api-key-add")).toBeEnabled();
    expect(
      screen.queryByTestId("source-api-key-add-disabled"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("source-api-key-masked"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete API Key" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("strike-key-input")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("source-api-key-add"));

    expect(screen.getByTestId("strike-key-input")).toBeInTheDocument();
    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();
    expect(screen.getByTestId("strike-key-opt-in")).toBeInTheDocument();
  });

  it("right-aligns Add key beside the state line", async () => {
    const enabledRender = renderTab();

    await screen.findByText("No key is kept for this account.");
    const enabledState = screen.getByTestId("source-api-key-state");
    const enabledAdd = screen.getByTestId("source-api-key-add");
    expect(enabledAdd).toBeEnabled();
    expectStateLineRow(enabledState, enabledAdd);

    fireEvent.click(enabledAdd);

    expect(screen.getByTestId("strike-key-input")).toBeInTheDocument();
    expect(screen.queryByTestId("source-api-key-add")).not.toBeInTheDocument();
    expect(enabledState.parentElement?.contains(enabledAdd)).toBe(false);
    const form = screen.getByTestId("strike-key-input").closest("form");
    expect(form?.parentElement).toHaveClass("w-full");
    expect(
      enabledState.compareDocumentPosition(form as Element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("strike-key-submit")).toBeInTheDocument();
    enabledRender.unmount();

    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    const disabledState = screen.getByTestId("source-api-key-state");
    const disabledWrapper = screen.getByTestId("source-api-key-add-disabled");
    const disabledAdd = screen.getByTestId("source-api-key-add");
    expect(disabledAdd).toBeDisabled();
    expect(disabledWrapper).toContainElement(disabledAdd);
    expect(disabledWrapper).toHaveClass("cursor-not-allowed");
    expectStateLineRow(disabledState, disabledWrapper);
    const masked = screen.getByTestId("source-api-key-masked");
    expect(disabledState.parentElement?.contains(masked)).toBe(false);
    expect(
      disabledWrapper.compareDocumentPosition(masked) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("adds a key bound to this source with the opt-in retained and no account picker", async () => {
    const source = makeStrikeSource();
    renderTab(source);

    await screen.findByText("No key is kept for this account.");
    fireEvent.click(screen.getByTestId("source-api-key-add"));
    fillBoundKey(SECRET, true);

    expect(
      await screen.findByText(
        "A key is kept on this device for this account.",
        undefined,
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-api-key-add")).toBeDisabled();
    expect(await readStrikeKey(source.id)).toBe(SECRET);
    expect(readSessionStrikeKey(source.id)).toBe(SECRET);
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("adds a session-only key bound to this source when the opt-in is off", async () => {
    const source = makeStrikeSource();
    renderTab(source);

    await screen.findByText("No key is kept for this account.");
    fireEvent.click(screen.getByTestId("source-api-key-add"));
    fillBoundKey(SECRET);

    expect(
      await screen.findByText(
        "A key is kept for this session only for this account.",
        undefined,
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    expect(await readStrikeKey(source.id)).toBeNull();
    expect(readSessionStrikeKey(source.id)).toBe(SECRET);
  });

  it("writes nothing in the bound form for a rejected key", async () => {
    const source = makeStrikeSource();
    renderTab(source);

    await screen.findByText("No key is kept for this account.");
    fireEvent.click(screen.getByTestId("source-api-key-add"));
    fillBoundKey("nope", true);

    expect(
      await screen.findByTestId("strike-key-error", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
    expect(await readStrikeKey(source.id)).toBeNull();
    expect(readSessionStrikeKey(source.id)).toBeNull();
    expect(screen.getByTestId("source-api-key-state")).toHaveTextContent(
      "No key is kept for this account.",
    );
  });

  it("delete icon beside the mask opens the confirm and confirming forgets both states; cancelling forgets nothing", async () => {
    const source = makeStrikeSource();
    const other = makeStrikeSource({ id: "src_other", label: "Other" });
    await saveStrikeKey(source.id, SECRET);
    await saveStrikeKey(other.id, OTHER_SECRET);
    rememberStrikeKey(source.id, SECRET);
    rememberStrikeKey(other.id, OTHER_SECRET);
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    fireEvent.click(screen.getByRole("button", { name: "Delete API Key" }));
    fireEvent.click(screen.getByTestId("source-api-key-remove-confirm"));

    expect(
      await screen.findByText("No key is kept for this account.", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-api-key-add")).toBeEnabled();
    expect(await readStrikeKey(source.id)).toBeNull();
    expect(readSessionStrikeKey(source.id)).toBeNull();
    expect(await readStrikeKey(other.id)).toBe(OTHER_SECRET);
    expect(readSessionStrikeKey(other.id)).toBe(OTHER_SECRET);
  });

  it("cancelling the remove confirm forgets nothing", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    fireEvent.click(screen.getByRole("button", { name: "Delete API Key" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep the key" }));

    await waitFor(() => {
      expect(
        screen.queryByTestId("source-api-key-remove-dialog"),
      ).not.toBeInTheDocument();
    });
    expect(await readStrikeKey(source.id)).toBe(SECRET);
    expect(readSessionStrikeKey(source.id)).toBe(SECRET);
    expect(screen.getByTestId("source-api-key-state")).toHaveTextContent(
      "A key is kept on this device for this account.",
    );
  });

  it("surfaces the storage-write error and keeps the present state when the persisted forget fails", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    rememberStrikeKey(source.id, SECRET);
    vi.spyOn(db["strike-keys"], "delete").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    fireEvent.click(screen.getByRole("button", { name: "Delete API Key" }));
    fireEvent.click(screen.getByTestId("source-api-key-remove-confirm"));

    expect(
      await screen.findByTestId("source-api-key-write-error", undefined, {
        timeout: 3000,
      }),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(await readStrikeKey(source.id)).toBe(SECRET);
    expect(readSessionStrikeKey(source.id)).toBe(SECRET);
    expect(screen.getByTestId("source-api-key-state")).toHaveTextContent(
      "A key is kept on this device for this account.",
    );
  });

  it("coinbase API Key tab states the feed is not available yet and renders no form", async () => {
    const coinbase = makeSource({
      id: "src_coinbase",
      kind: "coinbase",
      label: "Coinbase",
    });
    renderTab(coinbase);

    expect(
      await screen.findByText(
        "The Coinbase API key feed is not available yet.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("strike-key-input")).not.toBeInTheDocument();
    expect(screen.queryByTestId("source-api-key-add")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("source-api-key-masked"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete API Key" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("strike-key-submit")).not.toBeInTheDocument();
  });

  it("forgets a session-only key on confirmed remove", async () => {
    const source = makeStrikeSource();
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText(
      "A key is kept for this session only for this account.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete API Key" }));
    fireEvent.click(screen.getByTestId("source-api-key-remove-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("source-api-key-add")).toBeEnabled();
    });
    expect(readSessionStrikeKey(source.id)).toBeNull();
  });

  it("shows the same constant mask in a disabled input for a persisted and for a session-only key", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    rememberStrikeKey(source.id, SECRET);
    const persisted = renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    const persistedMask = screen.getByTestId("source-api-key-masked");
    expect(persistedMask).toBeDisabled();
    const persistedValue = (persistedMask as HTMLInputElement).value;
    expect(persistedValue.length).toBeGreaterThan(0);
    expect(persistedValue).not.toContain(SECRET);
    persisted.unmount();

    forgetAllSessionStrikeKeys();
    await clearStrikeKeys();
    rememberStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText(
      "A key is kept for this session only for this account.",
    );
    const sessionMask = screen.getByTestId("source-api-key-masked");
    expect(sessionMask).toBeDisabled();
    expect((sessionMask as HTMLInputElement).value).toBe(persistedValue);
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("delete icon is named 'Delete API Key'", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    const deleteButton = screen.getByRole("button", {
      name: "Delete API Key",
    });
    expect(deleteButton.tagName).toBe("BUTTON");
    expect(deleteButton).toBeEnabled();
    fireEvent.pointerEnter(deleteButton);
    fireEvent.mouseOver(deleteButton);
    expect(
      await screen.findByText("Delete API Key", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
  });

  it("disabled Add key explains itself", async () => {
    const source = makeStrikeSource();
    await saveStrikeKey(source.id, SECRET);
    renderTab(source);

    await screen.findByText("A key is kept on this device for this account.");
    expect(screen.getByTestId("source-api-key-add")).toBeDisabled();
    const wrapper = screen.getByTestId("source-api-key-add-disabled");
    expect(wrapper).toHaveClass("cursor-not-allowed");
    fireEvent.pointerEnter(wrapper);
    fireEvent.mouseOver(wrapper);
    expect(
      await screen.findByText(
        "A key is already present for this account. Remove it to add another.",
        undefined,
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
  });
});
