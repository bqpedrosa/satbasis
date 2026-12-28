"use client";

import type { Source } from "@satbasis/core";
import { useSourceIntake } from "@/hooks";
import { StatementCsvForm } from "./statement-csv-form";

type StrikeCsvFormProps = {
  onDone?: () => void;
  boundAccount?: Source;
};

export const StrikeCsvForm = ({
  onDone,
  boundAccount,
}: Readonly<StrikeCsvFormProps>) => {
  const { submitStrikeCsv } = useSourceIntake();

  return (
    <StatementCsvForm
      intake="strikeCsv"
      submit={submitStrikeCsv}
      onDone={onDone}
      boundAccount={boundAccount}
    />
  );
};
