"use client";

import type { SourceKind } from "@satbasis/core";
import { useState } from "react";
import { useSources } from "@/hooks";
import {
  accountsOfKind,
  NEW_ACCOUNT_ID,
  resolveAccountSelection,
} from "./sources";

export const useAccountSelection = (kind: SourceKind) => {
  const [chosenAccount, setChosenAccount] = useState<string | null>(null);
  const sources = useSources();
  const accounts = accountsOfKind(sources.data ?? [], kind);
  const { selectedId, account } = resolveAccountSelection(
    accounts,
    chosenAccount,
  );

  return {
    accounts,
    selectedId,
    account,
    isNewAccount: selectedId === NEW_ACCOUNT_ID,
    chooseAccount: setChosenAccount,
  };
};
