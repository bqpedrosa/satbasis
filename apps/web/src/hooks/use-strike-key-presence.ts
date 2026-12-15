import { useSyncExternalStore } from "react";
import { hasSessionStrikeKey, subscribeToSessionStrikeKeys } from "@/lib";
import { useStrikeKeySourceIds } from "./use-strike-key-source-ids";

export type StrikeKeyPresence = "persisted" | "session-only" | "none";

export const useStrikeKeyPresence = (sourceId: string): StrikeKeyPresence => {
  const storedSourceIds = useStrikeKeySourceIds();
  const hasSessionKey = useSyncExternalStore(
    subscribeToSessionStrikeKeys,
    () => hasSessionStrikeKey(sourceId),
    () => false,
  );

  if ((storedSourceIds.data ?? []).includes(sourceId)) {
    return "persisted";
  }

  return hasSessionKey ? "session-only" : "none";
};
