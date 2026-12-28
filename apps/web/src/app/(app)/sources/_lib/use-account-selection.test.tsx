import { makeDemoSource } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { upsertSources } from "@/lib/db";
import { createQueryWrapper } from "../../../../test/query-wrapper";
import { NEW_ACCOUNT_ID } from "./sources";
import { useAccountSelection } from "./use-account-selection";

describe("useAccountSelection", () => {
  it("defaults to the newest account of the intake's kind", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_coinbase",
        kind: "coinbase",
        label: "Coinbase",
      }),
    ]);
    const { result } = renderHook(() => useAccountSelection("coinbase"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts).toHaveLength(1);
    });
    expect(result.current.selectedId).toBe("src_coinbase");
    expect(result.current.isNewAccount).toBe(false);
  });

  it("does not offer another kind's accounts", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_coinbase",
        kind: "coinbase",
        label: "Coinbase",
      }),
    ]);
    const { result } = renderHook(() => useAccountSelection("strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts.length).toBeGreaterThan(0);
    });
    expect(
      result.current.accounts.every((account) => account.kind === "strike"),
    ).toBe(true);
    expect(result.current.accounts.map((account) => account.id)).not.toContain(
      "src_coinbase",
    );
  });

  it("offers a new account when none of the kind exists", async () => {
    const { result } = renderHook(() => useAccountSelection("coinbase"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts).toEqual([]);
    });
    expect(result.current.selectedId).toBe(NEW_ACCOUNT_ID);
    expect(result.current.account).toBeNull();
    expect(result.current.isNewAccount).toBe(true);
  });

  it("offers a new account beside the existing ones", async () => {
    const { result } = renderHook(() => useAccountSelection("strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts.length).toBeGreaterThan(0);
    });

    act(() => {
      result.current.chooseAccount(NEW_ACCOUNT_ID);
    });

    expect(result.current.selectedId).toBe(NEW_ACCOUNT_ID);
    expect(result.current.account).toBeNull();
    expect(result.current.isNewAccount).toBe(true);
  });

  it("resolves a chosen account by id", async () => {
    const { result } = renderHook(() => useAccountSelection("strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts.length).toBeGreaterThan(0);
    });
    const account = result.current.accounts[0];

    act(() => {
      result.current.chooseAccount(account?.id ?? "");
    });

    expect(result.current.account).toBe(account);
    expect(result.current.isNewAccount).toBe(false);
  });
});
