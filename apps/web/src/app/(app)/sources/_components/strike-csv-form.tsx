"use client";

import { useSourceIntake } from "@/hooks";
import { StatementCsvForm } from "./statement-csv-form";

type StrikeCsvFormProps = {
  onDone: () => void;
};

export const StrikeCsvForm = ({ onDone }: Readonly<StrikeCsvFormProps>) => {
  const { submitStrikeCsv } = useSourceIntake();

  return (
    <StatementCsvForm
      intake="strikeCsv"
      submit={submitStrikeCsv}
      onDone={onDone}
    />
  );
};
