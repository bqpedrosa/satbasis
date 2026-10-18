"use client";

import { useState } from "react";
import { useSources } from "@/hooks";
import {
  NEW_ACCOUNT_ID,
  resolveAccountSelection,
  strikeAccounts,
} from "./sources";

export const useStrikeAccountSelection = () => {
  const [chosenAccount, setChosenAccount] = useState<string | null>(null);
  const sources = useSources();
  const accounts = strikeAccounts(sources.data ?? []);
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
