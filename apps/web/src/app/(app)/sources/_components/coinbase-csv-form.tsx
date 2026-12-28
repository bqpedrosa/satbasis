"use client";

import type { Source } from "@satbasis/core";
import { useSourceIntake } from "@/hooks";
import { StatementCsvForm } from "./statement-csv-form";

type CoinbaseCsvFormProps = {
  onDone?: () => void;
  boundAccount?: Source;
};

export const CoinbaseCsvForm = ({
  onDone,
  boundAccount,
}: Readonly<CoinbaseCsvFormProps>) => {
  const { submitCoinbaseCsv } = useSourceIntake();

  return (
    <StatementCsvForm
      intake="coinbaseCsv"
      submit={submitCoinbaseCsv}
      onDone={onDone}
      boundAccount={boundAccount}
    />
  );
};
