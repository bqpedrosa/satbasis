"use client";

import type { ChangeEvent } from "react";
import { Input } from "@/components/ui";

type LedgerDateFilterProps = {
  value: string | null;
  ariaLabel: string;
  testId: string;
  onChange: (value: string | null) => void;
};

export const LedgerDateFilter = ({
  value,
  ariaLabel,
  testId,
  onChange,
}: Readonly<LedgerDateFilterProps>) => {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) =>
    onChange(event.target.value === "" ? null : event.target.value);

  return (
    <Input
      type="date"
      className="w-auto"
      value={value ?? ""}
      aria-label={ariaLabel}
      data-testid={testId}
      onChange={handleChange}
    />
  );
};
