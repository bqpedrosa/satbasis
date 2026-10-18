import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../../../../test/query-wrapper";
import { NEW_ACCOUNT_ID } from "./sources";
import { useStrikeAccountSelection } from "./use-strike-account-selection";

describe("useStrikeAccountSelection", () => {
  it("defaults to the newest strike account", async () => {
    const { result } = renderHook(() => useStrikeAccountSelection(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.accounts.length).toBeGreaterThan(0);
    });
    expect(result.current.selectedId).toBe(result.current.accounts[0]?.id);
    expect(result.current.isNewAccount).toBe(false);
  });

  it("offers a new account beside the existing ones", async () => {
    const { result } = renderHook(() => useStrikeAccountSelection(), {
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
    const { result } = renderHook(() => useStrikeAccountSelection(), {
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
