import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  forgetAllSessionStrikeKeys,
  forgetSessionStrikeKey,
  QUERY_KEYS,
  rememberStrikeKey,
} from "@/lib";
import { clearStrikeKeys, forgetStrikeKey, saveStrikeKey } from "@/lib/db";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useStrikeKeyPresence } from "./use-strike-key-presence";

const SOURCE_ID = "src_strike";
const OTHER_SOURCE_ID = "src_other";

const renderPresence = (sourceId: string = SOURCE_ID) => {
  const queryClient = createQueryClient();
  const rendered = renderHook(() => useStrikeKeyPresence(sourceId), {
    wrapper: createQueryWrapper(queryClient),
  });

  return { queryClient, ...rendered };
};

const invalidateStoredIds = async (
  queryClient: ReturnType<typeof createQueryClient>,
): Promise<void> => {
  await act(async () => {
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.strikeKeys.all,
    });
  });
};

beforeEach(async () => {
  forgetAllSessionStrikeKeys();
  await clearStrikeKeys();
});

afterEach(() => {
  forgetAllSessionStrikeKeys();
});

describe("useStrikeKeyPresence", () => {
  it("resolves persisted, session-only, and none per source", async () => {
    const { queryClient, result } = renderPresence();

    await waitFor(() => {
      expect(result.current).toBe("none");
    });

    act(() => {
      rememberStrikeKey(SOURCE_ID, "fake-session-key");
      rememberStrikeKey(OTHER_SOURCE_ID, "fake-other-session-key");
    });

    await waitFor(() => {
      expect(result.current).toBe("session-only");
    });

    await act(async () => {
      await saveStrikeKey(SOURCE_ID, "fake-persisted-key");
    });
    await invalidateStoredIds(queryClient);

    await waitFor(() => {
      expect(result.current).toBe("persisted");
    });

    act(() => {
      forgetSessionStrikeKey(SOURCE_ID);
    });

    expect(result.current).toBe("persisted");

    await act(async () => {
      await forgetStrikeKey(SOURCE_ID);
    });
    await invalidateStoredIds(queryClient);

    await waitFor(() => {
      expect(result.current).toBe("none");
    });
  });

  it("updates when a session key is remembered or forgotten, for this source only", async () => {
    const { result } = renderPresence(OTHER_SOURCE_ID);

    await waitFor(() => {
      expect(result.current).toBe("none");
    });

    act(() => {
      rememberStrikeKey(SOURCE_ID, "fake-session-key");
    });

    expect(result.current).toBe("none");

    act(() => {
      rememberStrikeKey(OTHER_SOURCE_ID, "fake-other-session-key");
    });

    await waitFor(() => {
      expect(result.current).toBe("session-only");
    });

    act(() => {
      forgetSessionStrikeKey(OTHER_SOURCE_ID);
    });

    await waitFor(() => {
      expect(result.current).toBe("none");
    });
  });
});
