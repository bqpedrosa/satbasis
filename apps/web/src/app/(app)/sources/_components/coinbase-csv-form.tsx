"use client";

import { useSourceIntake } from "@/hooks";
import { StatementCsvForm } from "./statement-csv-form";

type CoinbaseCsvFormProps = {
  onDone: () => void;
};

export const CoinbaseCsvForm = ({ onDone }: Readonly<CoinbaseCsvFormProps>) => {
  const { submitCoinbaseCsv } = useSourceIntake();

  return (
    <StatementCsvForm
      intake="coinbaseCsv"
      submit={submitCoinbaseCsv}
      onDone={onDone}
    />
  );
};
